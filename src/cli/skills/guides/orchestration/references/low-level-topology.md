# Low-level topology

```text
AGENT_LOFT terminal create --worktree active --title <task_name> --command "<agent_command>" --json
AGENT_LOFT terminal wait --terminal <handle> --for tui-idle --timeout-ms 60000 --json
AGENT_LOFT orchestration dispatch --task <task_id> --to <handle> --inject
```

To give a Task to a terminal or chat Agent Loft did not start:

```text
AGENT_LOFT orchestration worker-start --task <task_id> --terminal <handle> --json
```
