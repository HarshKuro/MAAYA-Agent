# Third-Party Notices

MAAYA incorporates design patterns, protocol specifications, and ported algorithms derived from open-source projects. All original copyright and license notices are preserved below.

## Freefall

- **Repository:** https://github.com/walidboulanouar/freefall
- **License:** MIT License
- **Copyright:** Copyright (c) 2026 Freefall contributors
- **Usage in MAAYA:** Reference architecture, line-command grammar, client-brain protocol v1 schema, safety gate heuristics, six-clocks telemetry model, instant-command matcher, and model catalog structure. All implementations in MAAYA are freshly authored in TypeScript for MAAYA's unified architecture and do not use the Freefall name or logo.

```text
MIT License

Copyright (c) 2026 Freefall contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Runtime & Build Dependencies

| Package | License | Purpose |
|---------|---------|---------|
| `commander` | MIT | CLI argument parsing |
| `dotenv` | BSD-2-Clause | Environment configuration loading |
| `pg` | MIT | PostgreSQL client for persistent memory & RAG |
| `typescript` | Apache-2.0 | TypeScript compiler and typechecker |
| `@types/node` | MIT | Node.js TypeScript definitions |
| `@types/pg` | MIT | PostgreSQL TypeScript definitions |
