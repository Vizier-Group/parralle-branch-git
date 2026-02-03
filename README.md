# Parallel Branch Monitor (PBM)

**When multiple AI coding agents work on parallel branches, they don't know what each other are touching. Conflicts are only discovered at merge time — after the work is done. PBM detects and resolves these conflicts in real-time, before they happen.**

```mermaid
flowchart TB
    subgraph Agent["LLM Agent"]
        A1[pbm check file.ts]
        A2{safe?}
        A3[Edit file]
        A4[pbm resolve file.ts]
        A5[Choose resolution]
    end

    subgraph PBM["PBM Engine"]
        P1[Worktree Discovery]
        P2[Diff Cache]
        P3[Conflict Detector]
        P4[AST Analyzer]
        P5[Surgical Patcher]
        P6[Validator]
        P7[Resolution Ledger]
    end

    subgraph Git["Git Worktrees"]
        W1[main]
        W2[feature-a]
        W3[feature-b]
    end

    A1 --> P3
    P1 --> W1 & W2 & W3
    P3 --> P2
    P3 --> P4
    P3 --> A2
    A2 -->|yes| A3
    A2 -->|no| A4
    A4 --> P3
    A5 --> P5
    P5 --> P6
    P6 -->|pass| P7
    P6 -->|fail| P5
```

## For LLM Agents: Quick Reference

### Before modifying a file:

```bash
pbm check src/auth.ts --json
```

```json
{
  "file": "src/auth.ts",
  "safe": false,
  "conflicts": [{
    "branch": "feature-payments",
    "functions": ["validateToken"],
    "lines": [45, 82]
  }]
}
```

- If `safe: true` → proceed with your edit
- If `safe: false` → avoid the listed functions/lines or resolve first

### To resolve a conflict:

```bash
# See both versions
pbm resolve src/auth.ts --json

# Accept the other branch's version
pbm resolve src/auth.ts --accept theirs --function validateToken

# Or apply your own merged code
pbm resolve src/auth.ts --apply "function validateToken() { ... }" --function validateToken
```

### After resolution:

```bash
pbm check src/auth.ts --json
# → { "safe": true, "conflicts": [] }
```

---

## Installation

```bash
cd /path/to/pbm
npm install && npm run build
npm link  # Makes 'pbm' available globally
```

---

## Commands

| Command | Purpose |
|---------|---------|
| `pbm check <file> --json` | Pre-check before editing |
| `pbm resolve <file>` | Show conflicting versions |
| `pbm resolve <file> --accept ours\|theirs --function <name>` | Apply resolution |
| `pbm resolve <file> --apply "<code>" --function <name>` | Apply custom merge |
| `pbm conflicts --json` | List all active conflicts |
| `pbm worktree list` | Show all worktrees |
| `pbm worktree add <branch>` | Create a worktree |
| `pbm start` | Start the daemon |
| `pbm status` | Show daemon status |

---

## How It Works

### Detection

1. **Worktree Discovery** — Runs `git worktree list` to find all working directories
2. **Diff Computation** — For each branch, computes `git diff main...branch`
3. **Hunk Overlap** — Compares line ranges across branches
4. **AST Analysis** — For TypeScript, identifies which functions were touched

### Resolution

1. **Three-Way Diff** — Shows `ours`, `theirs`, and `base` versions of each function
2. **Surgical Patching** — Replaces only the specified function, preserves rest of file
3. **Validation** — Runs typecheck/lint after patch
4. **Rollback** — If validation fails, restores exact original file content
5. **Ledger** — Records resolution in `.pbm/resolutions.json`

### Rollback Safety

When validation fails, PBM restores the **exact file content** from before the patch (not `git checkout`). This preserves any other uncommitted changes in your working tree.

---

## Resolution Flow for Agents

```
1. pbm check file.ts --json
   └─→ { safe: false, conflicts: [...] }

2. pbm resolve file.ts --json
   └─→ { conflicts: [{ function: "foo", ours: {...}, theirs: {...}, base: {...} }] }

3. Agent decides: accept theirs, keep ours, or generate merged code

4. pbm resolve file.ts --accept theirs --function foo
   └─→ Patches file, runs validation
   └─→ If validation fails: rolls back, returns errors
   └─→ If validation passes: records in ledger

5. pbm check file.ts --json
   └─→ { safe: true, conflicts: [] }  (conflict now resolved)
```

---

## JSON Response Schemas

### `pbm check <file> --json`

```json
{
  "file": "string",
  "safe": "boolean",
  "conflicts": [{
    "branch": "string",
    "functions": ["string"],
    "lines": [1, 2, 3]
  }]
}
```

### `pbm resolve <file> --json`

```json
{
  "file": "string",
  "conflicts": [{
    "function": "string",
    "ours": { "branch": "string", "code": "string", "startLine": 1, "endLine": 10 },
    "theirs": { "branch": "string", "code": "string", "startLine": 1, "endLine": 10 },
    "base": { "branch": "string", "code": "string", "startLine": 1, "endLine": 10 }
  }]
}
```

### `pbm resolve <file> --accept <choice> --function <name> --json`

```json
{
  "status": "applied | rolled_back | error",
  "function": "string",
  "file": "string",
  "validation": [{
    "step": "typecheck | lint | test",
    "pass": "boolean",
    "errors": ["string"],
    "duration": 123
  }],
  "error": "string (optional)"
}
```

---

## Configuration

Create `.pbmrc` in your repo or worktree:

```json
{
  "validate": {
    "typecheck": "npx tsc --noEmit",
    "lint": "npx eslint {file}",
    "test": "npx vitest related {file}"
  }
}
```

---

## WebSocket API

Connect to `ws://localhost:9876` for real-time events:

```javascript
const ws = new WebSocket('ws://localhost:9876');

ws.on('message', (data) => {
  const event = JSON.parse(data);
  // event.type: 'status' | 'conflict' | 'resolved'
});
```

---

## License

MIT
