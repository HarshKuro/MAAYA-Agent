import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as os from 'node:os';
import { getPool, closePool, DatabaseMigrator } from '@maaya/memory';
import { MaayaCore } from '@maaya/core';
import {
  PermissionEngine,
  ToolAuditLogger,
  SecurityViolation,
  ModePolicyViolation,
  sanitizeSecrets,
} from '@maaya/security';
import {
  ToolRegistry,
  FilesystemReadTool,
  FilesystemWriteTool,
  FilesystemDeleteTool,
  TerminalExecuteTool,
  GitStatusTool,
  GitCommitTool,
  GitPushTool,
  MemoryReadTool,
  MemoryWriteTool,
  createDefaultToolRegistry,
} from '@maaya/tools';

test('Phase 7 — Host Tools, Permission Engine & Security Audit Tests', async (t) => {
  const pool = getPool();
  const migrator = new DatabaseMigrator(pool);
  await migrator.migrate();

  const auditLogger = new ToolAuditLogger(pool);

  // Temporary test directory for filesystem tools
  const testDir = path.join(os.tmpdir(), `maaya-test-p7-${Date.now()}`);
  await fs.mkdir(testDir, { recursive: true });

  t.after(async () => {
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch {}
    await closePool();
  });

  await t.test('1. filesystem.write pauses for confirmation before writing (ASK policy)', async () => {
    let confirmationPrompted = false;
    let allowConfirmation = false;

    const engine = new PermissionEngine({
      confirmationHandler: async (req) => {
        confirmationPrompted = true;
        assert.equal(req.toolName, 'filesystem.write');
        assert.ok(req.summary);
        return allowConfirmation;
      },
    });

    const registry = new ToolRegistry({
      permissionEngine: engine,
      auditLogger,
      tools: [new FilesystemWriteTool()],
    });

    const targetFile = path.join(testDir, 'confirm-test.txt');

    // 1a. User DENIES confirmation -> file should NOT be written
    allowConfirmation = false;
    confirmationPrompted = false;
    const deniedResult = await registry.execute('filesystem.write', {
      path: targetFile,
      content: 'hello denied',
    }, { activeMode: 'work' });

    assert.equal(deniedResult.success, false);
    assert.equal(confirmationPrompted, true, 'Confirmation prompt must be triggered for filesystem.write');
    assert.ok(deniedResult.error?.includes('denied'), 'Result error must mention denied permission');

    let fileExists = false;
    try {
      await fs.access(targetFile);
      fileExists = true;
    } catch {
      fileExists = false;
    }
    assert.equal(fileExists, false, 'File must not exist when permission is denied');

    // 1b. User GRANTS confirmation -> file should be written
    allowConfirmation = true;
    confirmationPrompted = false;
    const approvedResult = await registry.execute('filesystem.write', {
      path: targetFile,
      content: 'hello approved content',
    }, { activeMode: 'work' });

    assert.equal(approvedResult.success, true);
    assert.equal(confirmationPrompted, true);
    const written = await fs.readFile(targetFile, 'utf8');
    assert.equal(written, 'hello approved content');
  });

  await t.test('2. filesystem.read and git.status execute automatically without prompting (AUTO)', async () => {
    let confirmationCount = 0;
    const engine = new PermissionEngine({
      confirmationHandler: async () => {
        confirmationCount++;
        return true;
      },
    });

    const registry = new ToolRegistry({
      permissionEngine: engine,
      auditLogger,
      tools: [new FilesystemReadTool(), new GitStatusTool()],
    });

    // Write a dummy file to read
    const readFile = path.join(testDir, 'auto-read.txt');
    await fs.writeFile(readFile, 'automatic read content without confirmation', 'utf8');

    // Execute filesystem.read
    const readResult = await registry.execute('filesystem.read', {
      path: readFile,
    }, { activeMode: 'work' });

    assert.equal(readResult.success, true);
    assert.equal(readResult.output?.content, 'automatic read content without confirmation');
    assert.equal(confirmationCount, 0, 'filesystem.read must be AUTO and not trigger confirmation');

    // Execute git.status
    const gitResult = await registry.execute('git.status', {}, { activeMode: 'work' });
    assert.equal(gitResult.success, true);
    assert.ok(gitResult.output?.output !== undefined, 'git.status output must contain status/branch output');
    assert.equal(confirmationCount, 0, 'git.status must be AUTO and not trigger confirmation');
  });

  await t.test('3. Hard floor: delete_file and filesystem.delete cannot be configured to AUTO and always request confirmation', async () => {
    const engine = new PermissionEngine();

    // 3a. Attempting to set delete_file or filesystem.delete to AUTO must throw SecurityViolation
    assert.throws(() => {
      engine.setRule({
        toolName: 'delete_file',
        policyAction: 'AUTO',
        permissionClasses: ['DELETE'],
        riskLevel: 'high',
      });
    }, SecurityViolation, 'Configuring delete_file to AUTO must throw SecurityViolation');

    assert.throws(() => {
      engine.setRule({
        toolName: 'filesystem.delete',
        policyAction: 'AUTO',
        permissionClasses: ['DELETE'],
        riskLevel: 'high',
      });
    }, SecurityViolation, 'Configuring filesystem.delete to AUTO must throw SecurityViolation');

    // 3b. Verify execution ALWAYS requires confirmation
    let confirmPrompted = false;
    const confirmEngine = new PermissionEngine({
      confirmationHandler: async (req) => {
        confirmPrompted = true;
        assert.equal(req.riskLevel, 'high');
        return true;
      },
    });

    const registry = new ToolRegistry({
      permissionEngine: confirmEngine,
      auditLogger,
      tools: [new FilesystemDeleteTool()],
    });

    const toDeleteFile = path.join(testDir, 'to-delete.txt');
    await fs.writeFile(toDeleteFile, 'soon to be deleted', 'utf8');

    const delResult = await registry.execute('filesystem.delete', {
      path: toDeleteFile,
    }, { activeMode: 'work' });

    assert.equal(delResult.success, true);
    assert.equal(confirmPrompted, true, 'filesystem.delete must prompt for confirmation');

    let stillExists = true;
    try {
      await fs.access(toDeleteFile);
    } catch {
      stillExists = false;
    }
    assert.equal(stillExists, false, 'File must be deleted after confirmation granted');
  });

  await t.test('4. Every tool call (approved, auto, or denied) produces a durable audit record containing activeMode', async () => {
    const testMode = 'work';
    const recentLogs = await auditLogger.getRecentLogs(10);
    assert.ok(recentLogs.length > 0, 'Durable audit logs must exist in PostgreSQL');

    // Check that every record has activeMode populated
    for (const log of recentLogs) {
      assert.ok(log.activeMode, 'Every audit record must specify activeMode');
      assert.ok(log.toolName, 'Every audit record must specify toolName');
      assert.ok(['success', 'denied', 'failure'].includes(log.status), `Valid status expected: ${log.status}`);
      assert.ok(['auto', 'granted', 'denied'].includes(log.userApproval), `Valid approval expected: ${log.userApproval}`);
    }

    const summary = await auditLogger.getAuditSummary();
    assert.ok(summary.total >= recentLogs.length);
  });

  await t.test('5. Mode-aware permission defaults: personal denies business tools, study denies terminal execution', async () => {
    const engine = new PermissionEngine();

    // 5a. Personal mode denies business tools
    const personalBizReq = {
      toolName: 'business.create_invoice',
      permissionClasses: ['FINANCIAL'],
      riskLevel: 'high',
      activeMode: 'personal',
    };
    const personalEval = engine.evaluate(personalBizReq);
    assert.equal(personalEval.allowed, false, 'Personal mode must deny business/financial tools');
    assert.equal(personalEval.policyAction, 'DENIED');

    await assert.rejects(
      async () => engine.enforcePermission(personalBizReq),
      ModePolicyViolation,
      'Personal mode executing business tool must throw ModePolicyViolation'
    );

    const personalPerm = await engine.requestPermission(personalBizReq);
    assert.equal(personalPerm.granted, false);
    assert.equal(personalPerm.approval, 'denied');

    // 5b. Study mode denies terminal.execute
    const studyTerminalReq = {
      toolName: 'terminal.execute',
      permissionClasses: ['EXECUTE'],
      riskLevel: 'high',
      activeMode: 'study',
    };
    const studyEval = engine.evaluate(studyTerminalReq);
    assert.equal(studyEval.allowed, false, 'Study mode must deny terminal execution');
    assert.equal(studyEval.policyAction, 'DENIED');

    await assert.rejects(
      async () => engine.enforcePermission(studyTerminalReq),
      ModePolicyViolation,
      'Study mode executing terminal tool must throw ModePolicyViolation'
    );

    const studyPerm = await engine.requestPermission(studyTerminalReq);
    assert.equal(studyPerm.granted, false);
    assert.equal(studyPerm.approval, 'denied');

    // 5c. Study mode restricts filesystem write outside study folders
    const outOfBoundsStudyReq = {
      toolName: 'filesystem.write',
      permissionClasses: ['WRITE'],
      riskLevel: 'medium',
      activeMode: 'study',
      parameters: { path: 'C:/Windows/System32/evil.bat' },
    };
    const outOfBoundsEval = engine.evaluate(outOfBoundsStudyReq);
    assert.equal(outOfBoundsEval.allowed, false, 'Study mode must deny write outside study folder');

    // 5d. Work mode permits normal tools
    const workTerminalEval = engine.evaluate({
      toolName: 'terminal.execute',
      permissionClasses: ['EXECUTE'],
      riskLevel: 'high',
      activeMode: 'work',
    });
    assert.equal(workTerminalEval.allowed, true, 'Work mode must permit tools per standard policy');
    assert.equal(workTerminalEval.policyAction, 'ASK');
  });

  await t.test('6. Secret sanitization: passwords and tokens in arguments are redacted in audit logs', async () => {
    const rawArgs = {
      apiKey: 'sk-ant-api03-abcdef1234567890abcdef',
      dbPassword: 'super_secret_password_123',
      user: 'admin',
      token: 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890',
      nested: {
        bearer: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-IDcSemACt8x4iTMCda8Yhe3iZaWbvV5XKSTbuAn0M',
        safeData: 'hello world',
      },
    };

    const sanitized = sanitizeSecrets(rawArgs);
    assert.equal(sanitized.user, 'admin');
    assert.equal(sanitized.nested.safeData, 'hello world');
    assert.equal(sanitized.apiKey, '[REDACTED_SECRET]');
    assert.equal(sanitized.dbPassword, '[REDACTED_SECRET]');
    assert.equal(sanitized.token, '[REDACTED_SECRET]');
    assert.equal(sanitized.nested.bearer, '[REDACTED_SECRET]');

    // Confirm that ToolAuditLogger actually writes sanitized records to DB
    const logId = await auditLogger.log({
      toolName: 'test.secret_tool',
      arguments: rawArgs,
      permissionClasses: ['READ'],
      userApproval: 'auto',
      status: 'success',
      activeMode: 'work',
    });

    const logs = await auditLogger.getLogsByTool('test.secret_tool', 1);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].arguments.apiKey, '[REDACTED_SECRET]');
    assert.equal(logs[0].arguments.dbPassword, '[REDACTED_SECRET]');
    assert.equal(logs[0].arguments.token, '[REDACTED_SECRET]');
    assert.equal(logs[0].arguments.user, 'admin');
  });

  await t.test('7. Terminal execution: runs cross-platform commands with stdout/stderr capture and timeout handling', async () => {
    const engine = new PermissionEngine({
      confirmationHandler: async () => true,
    });

    const registry = new ToolRegistry({
      permissionEngine: engine,
      auditLogger,
      tools: [new TerminalExecuteTool()],
    });

    // 7a. Normal command execution
    const echoCmd = process.platform === 'win32' ? 'Write-Output "terminal-success"' : 'echo "terminal-success"';
    const execResult = await registry.execute('terminal.execute', {
      command: echoCmd,
    }, { activeMode: 'work' });

    assert.equal(execResult.success, true);
    assert.ok(execResult.output?.stdout?.includes('terminal-success'), 'Stdout must contain command output');
    assert.equal(execResult.output?.exitCode, 0);

    // 7b. Timeout handling
    const sleepCmd = process.platform === 'win32' ? 'Start-Sleep -Seconds 3' : 'sleep 3';
    const timeoutResult = await registry.execute('terminal.execute', {
      command: sleepCmd,
      timeoutMs: 400,
    }, { activeMode: 'work' });

    assert.equal(timeoutResult.success, false);
    assert.ok(timeoutResult.error?.includes('timed out') || timeoutResult.error?.includes('timeout'));
  });

  await t.test('8. Full pipeline integration: ToolSelection -> PermissionCheck -> ToolExecution -> Observation in Core', async () => {
    const defaultRegistry = createDefaultToolRegistry({
      auditLogger,
    });

    const core = new MaayaCore({
      toolRegistry: defaultRegistry,
    });

    // Test file to read via pipeline
    const pipelineFile = path.join(testDir, 'pipeline-read.txt');
    await fs.writeFile(pipelineFile, 'pipeline observation verification content', 'utf8');

    // Run pipeline with tool call
    const runRes = await core.runPipeline(
      `read file ${pipelineFile}`,
      undefined,
      'work',
      undefined,
      [{ name: 'filesystem.read', params: { path: pipelineFile } }]
    );

    const ctx = runRes.context;
    assert.ok(ctx.executedStages.includes('tool-selection'), 'Must execute tool-selection stage');
    assert.ok(ctx.executedStages.includes('permission-check'), 'Must execute permission-check stage');
    assert.ok(ctx.executedStages.includes('tool-execution'), 'Must execute tool-execution stage');
    assert.ok(ctx.executedStages.includes('observation'), 'Must execute observation stage');

    assert.ok(ctx.toolResults && ctx.toolResults.length === 1);
    assert.equal(ctx.toolResults[0].name, 'filesystem.read');
    assert.equal(ctx.toolResults[0].success, true);
    assert.equal(ctx.toolResults[0].result?.content, 'pipeline observation verification content');

    assert.ok(ctx.observations && ctx.observations.length > 0);
    assert.ok(ctx.builtContext.includes('[OBSERVATIONS]'));
    assert.ok(ctx.builtContext.includes('pipeline observation verification content'));
  });
});
