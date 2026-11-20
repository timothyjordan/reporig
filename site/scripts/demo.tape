# Charm VHS tape for deterministic offline CLI demo (--mode cli)
# Styled in the Modern Nautical Rigging hull-navy palette.

Output "__MEDIA_DIR__/demo.webm"
Output "__MEDIA_DIR__/demo.mp4"

Set Shell "bash"
Set FontSize 16
Set Width 1100
Set Height 688
Set Padding 24
Set TypingSpeed 40ms
Set Theme { "name": "Admiralty INT-1 Chart", "black": "#071626", "red": "#D94F2A", "green": "#16795F", "yellow": "#E2AC48", "blue": "#5CA8C7", "magenta": "#B62684", "cyan": "#67C7EB", "white": "#F4F8FA", "brightBlack": "#446582", "brightRed": "#E86A48", "brightGreen": "#4AD295", "brightYellow": "#ECC06B", "brightBlue": "#89C4DC", "brightMagenta": "#D85CA8", "brightCyan": "#9BE0F8", "brightWhite": "#FFFFFF", "background": "#0B2239", "foreground": "#F4F8FA", "selection": "#1B3F63", "cursor": "#D94F2A" }

Hide
Type "export PS1='$ '"
Enter
Type "clear"
Enter
Show

Sleep 500ms
Type "node __REPO_ROOT__/skills/reporig/scripts/cli.mjs inspect"
Enter
Sleep 2s

Type "node __REPO_ROOT__/skills/reporig/scripts/cli.mjs preset --id adversarial-zero-trust --cwd . > /tmp/demo-reporig.json"
Enter
Sleep 1.5s

Type "node __REPO_ROOT__/skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/demo-reporig.json --skip-skills --dry-run"
Enter
Sleep 2.5s

Type "node __REPO_ROOT__/skills/reporig/scripts/cli.mjs apply --cwd . --config /tmp/demo-reporig.json --skip-skills"
Enter
Sleep 2s

Type "ls -la AGENTS.md CLAUDE.md .agents/"
Enter
Sleep 3s
