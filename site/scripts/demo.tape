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
Set Theme { "name": "Modern Nautical Rigging", "black": "#09131F", "red": "#D94F2A", "green": "#1F7A63", "yellow": "#D49B35", "blue": "#4E89B8", "magenta": "#9E7CC1", "cyan": "#5FC3A7", "white": "#F4F1E8", "brightBlack": "#4A5F75", "brightRed": "#E86A48", "brightGreen": "#5FC3A7", "brightYellow": "#E5B85B", "brightBlue": "#7FB3DC", "brightMagenta": "#B79CD6", "brightCyan": "#87DAC2", "brightWhite": "#FFFFFF", "background": "#0E1D2F", "foreground": "#F4F1E8", "selection": "#223D5C", "cursor": "#D94F2A" }

Hide
Type "export PS1='$ '"
Enter
Type "clear"
Enter
Show

Sleep 500ms
Type "node __REPO_ROOT__/skills/reporig/scripts/cli.mjs inspect --cwd ."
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
