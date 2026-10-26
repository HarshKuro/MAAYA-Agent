/**
 * Actionable Error Formatter & Diagnostic Messages
 * Formats errors across database, model providers, and security checks
 * with clear root-cause diagnosis and copy-pasteable fix commands.
 */

import { colors, glyphs, drawBox, divider } from './theme.js';

export interface ActionableErrorDetails {
  title: string;
  message: string;
  resolution: string[];
  docUrl?: string;
}

export function diagnoseError(err: unknown): ActionableErrorDetails {
  const errMsg = err instanceof Error ? err.message : String(err);
  const errCode = (err as Record<string, unknown>)?.code;

  // 1. PostgreSQL unreachable
  if (
    errMsg.includes('ECONNREFUSED') && (errMsg.includes('5432') || errMsg.includes('5433') || errMsg.includes('5434')) ||
    errMsg.includes('connect ECONNREFUSED 127.0.0.1:5434') ||
    errMsg.includes('connect ECONNREFUSED') && errMsg.toLowerCase().includes('postgres')
  ) {
    return {
      title: 'Database Service Unreachable',
      message: 'Cannot connect to the MAAYA PostgreSQL database container.',
      resolution: [
        `Start PostgreSQL with Docker: ${colors.bold('npm run db:up')}`,
        `Verify connection status:     ${colors.bold('npm run db:check')}`,
        `Check container logs:         ${colors.bold('npm run db:logs')}`,
        `Confirm POSTGRES_PORT in .env (default 5434).`,
      ],
    };
  }

  // 2. PostgreSQL authentication or missing database
  if (errMsg.includes('password authentication failed') || errMsg.includes('database "maaya" does not exist')) {
    return {
      title: 'Database Credentials or Schema Error',
      message: 'PostgreSQL rejected the configured database credentials or the database does not exist.',
      resolution: [
        `Verify DATABASE_URL in .env matches your docker-compose.yml configuration.`,
        `Run migration status check:   ${colors.bold('npm run db:status')}`,
        `Run database migrations:      ${colors.bold('npm run db:migrate')}`,
      ],
    };
  }

  // 3. Model Provider unconfigured or missing API key
  if (
    errMsg.includes('API key') ||
    errMsg.includes('GROQ_API_KEY') ||
    errMsg.includes('OPENROUTER_API_KEY') ||
    errMsg.includes('Unauthorized') ||
    errMsg.includes('401')
  ) {
    return {
      title: 'Model Provider Authentication Failed',
      message: 'The active model provider requires a valid API key.',
      resolution: [
        `Check your ${colors.bold('.env')} file in the workspace root.`,
        `For Groq (cloud):       Add ${colors.bold('GROQ_API_KEY=gsk_...')} to .env`,
        `For OpenRouter (cloud): Add ${colors.bold('OPENROUTER_API_KEY=sk-or-...')} to .env`,
        `For local models:       Set active provider to 'ollama' or 'lmstudio'.`,
      ],
    };
  }

  // 4. Local Ollama unreachable
  if (errMsg.includes('11434') || errMsg.toLowerCase().includes('ollama') && errMsg.includes('ECONNREFUSED')) {
    return {
      title: 'Local Ollama Server Offline',
      message: 'Could not connect to the local Ollama instance on port 11434.',
      resolution: [
        `Start Ollama in a terminal:   ${colors.bold('ollama serve')}`,
        `Verify model is downloaded:   ${colors.bold('ollama list')}`,
        `Download recommended model:  ${colors.bold('ollama pull llama3:8b')}`,
      ],
    };
  }

  // 5. LM Studio unreachable
  if (errMsg.includes('1234') || errMsg.toLowerCase().includes('lmstudio') && errMsg.includes('ECONNREFUSED')) {
    return {
      title: 'LM Studio Server Offline',
      message: 'Could not connect to LM Studio local server on port 1234.',
      resolution: [
        `Open LM Studio on your machine.`,
        `Navigate to the Local Server tab and click "Start Server".`,
        `Ensure server port is set to 1234.`,
      ],
    };
  }

  // 6. Security / Hard Floor Violation
  if (errMsg.includes('SecurityViolation') || errMsg.includes('hard floor') || errMsg.includes('denied')) {
    return {
      title: 'Security Permission Denied',
      message: errMsg,
      resolution: [
        `Inspect registered tools:     ${colors.bold('node apps/cli/dist/index.js tools')}`,
        `Inspect security audit log:   ${colors.bold('node apps/cli/dist/index.js audit')}`,
        `Check current mode policy:    ${colors.bold('node apps/cli/dist/index.js mode')}`,
      ],
    };
  }

  // Default fallback
  return {
    title: 'Execution Error',
    message: errMsg || 'An unexpected error occurred during execution.',
    resolution: [
      `Run the health diagnostic:    ${colors.bold('node apps/cli/dist/index.js doctor')}`,
      `Review recent logs or inspect your configuration in .env.`,
    ],
  };
}

export function formatActionableError(err: unknown): string {
  const diagnosis = diagnoseError(err);

  const lines = [
    `${glyphs.cross} ${colors.danger(diagnosis.title)}`,
    divider(56),
    colors.white(diagnosis.message),
    '',
    colors.bold(colors.yellow('Actionable Resolution:')),
    ...diagnosis.resolution.map((r) => `  ${glyphs.arrow} ${r}`),
  ];

  return '\n' + drawBox(lines, {
    width: 60,
    borderColor: colors.red,
  }) + '\n';
}

export interface ConfirmationDetails {
  toolName: string;
  riskLevel: string;
  permissionClasses: string[];
  activeMode: string;
  parameters?: Record<string, unknown>;
}

export function formatConfirmationCard(req: ConfirmationDetails): string {
  const riskBadge =
    req.riskLevel.toUpperCase() === 'HIGH'
      ? colors.danger('● HIGH RISK (ALWAYS ASK)')
      : req.riskLevel.toUpperCase() === 'MED'
      ? colors.warning('● MEDIUM RISK (ASK)')
      : colors.info('● LOW RISK');

  const lines = [
    `${glyphs.warning}  ${colors.bold('ACTION CONFIRMATION REQUIRED')}`,
    divider(56),
    `Tool:        ${colors.highlight(req.toolName)}`,
    `Risk Level:  ${riskBadge}`,
    `Permissions: ${colors.muted(req.permissionClasses.join(', '))}`,
    `Active Mode: ${colors.cyan(req.activeMode)}`,
  ];

  if (req.parameters && Object.keys(req.parameters).length > 0) {
    lines.push('');
    lines.push(colors.bold('Parameters:'));
    for (const [key, val] of Object.entries(req.parameters)) {
      lines.push(`  ${colors.muted(key)}: ${colors.highlight(JSON.stringify(val))}`);
    }
  }

  return '\n' + drawBox(lines, {
    width: 60,
    borderColor: colors.yellow,
  }) + '\n';
}
