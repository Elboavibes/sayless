#!/bin/sh
# Tests for scripts/speak.sh with fake edge-tts, uvx, afplay and say.
# Run: sh tests/speak.test.sh

here=$(cd "$(dirname "$0")/.." && pwd)
speak="$here/scripts/speak.sh"
failed=0

# Makes a fresh sandbox: $box/bin holds the fakes, $box/dir is SAYLESS_DIR.
# $1 = how the fake edge-tts and uvx behave: ok | fail
setup() {
  box=$(mktemp -d)
  mkdir -p "$box/bin" "$box/dir"
  log="$box/calls.log"
  : > "$log"
  if [ "$1" = ok ]; then
    cat > "$box/bin/edge-tts" <<EOF
#!/bin/sh
echo "edge-tts \$*" >> "$log"
while [ \$# -gt 0 ]; do [ "\$1" = --write-media ] && printf 'ID3fake' > "\$2"; shift; done
EOF
  else
    printf '#!/bin/sh\necho "edge-tts $*" >> "%s"\nexit 1\n' "$log" > "$box/bin/edge-tts"
  fi
  printf '#!/bin/sh\necho "uvx $*" >> "%s"\nexit 1\n' "$log" > "$box/bin/uvx"
  printf '#!/bin/sh\necho "say $*" >> "%s"\n' "$log" > "$box/bin/say"
  # afplay writes its pid, then sleeps for $AFPLAY_SLEEP seconds (default 0).
  printf '#!/bin/sh\necho "afplay $*" >> "%s"\necho $$ > "%s"\nexec sleep "${AFPLAY_SLEEP:-0}"\n' "$log" "$box/afplay.pid" > "$box/bin/afplay"
  chmod +x "$box/bin/"*
}

run_say() {
  PATH="$box/bin:$PATH" SAYLESS_DIR="$box/dir" SAYLESS_TEXT="$1" \
    SAYLESS_VOICE=it-IT-IsabellaNeural SAYLESS_RATE=+0% SAYLESS_MACVOICE= \
    sh "$speak" say
}

# Waits (max 5 s) until $log has a line matching $1.
wait_for() {
  i=0
  while [ $i -lt 50 ]; do
    grep -q "$1" "$log" 2>/dev/null && return 0
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

check() { # $1 = case name, $2 = 0 for pass
  if [ "$2" -eq 0 ]; then echo "PASS $1"; else echo "FAIL $1"; failed=1; fi
}

# edge_ok: edge-tts makes the mp3, afplay plays it, the Mac voice stays silent.
setup ok
run_say "Ho sistemato il bottone."
wait_for '^afplay'
sleep 0.3
ok=1
grep -q -- '^edge-tts --voice it-IT-IsabellaNeural --rate=+0% ' "$log" && grep -q '^afplay .*last.mp3' "$log" && ! grep -q '^say' "$log" \
  && [ "$(cat "$box/dir/last.voice")" = it-IT-IsabellaNeural ] && ok=0
check edge_ok $ok
[ $ok -eq 0 ] || cat "$log"

# fallback_to_say: edge-tts and uvx fail, so the Mac voice speaks.
setup fail
run_say "Niente internet."
wait_for '^say'
sleep 0.3
ok=1
[ "$(tail -n 1 "$log" | cut -d' ' -f1)" = say ] && ! grep -q '^afplay' "$log" && ok=0
check fallback_to_say $ok
[ $ok -eq 0 ] || cat "$log"

# quoting: quotes, apostrophes and $ reach last.txt unchanged.
setup ok
text="L'utente ha scritto \"ciao\" e \$HOME"
run_say "$text"
wait_for '^afplay'
ok=1
[ "$(cat "$box/dir/last.txt")" = "$text" ] && ok=0
check quoting $ok

# stop_kills_previous: stop ends the playback in progress and removes the pid.
setup ok
AFPLAY_SLEEP=30 run_say "Una frase lunga."
wait_for '^afplay'
sleep 0.3
player=$(cat "$box/afplay.pid")
PATH="$box/bin:$PATH" SAYLESS_DIR="$box/dir" sh "$speak" stop
sleep 0.3
ok=1
[ -n "$player" ] && ! kill -0 "$player" 2>/dev/null && [ ! -e "$box/dir/pid" ] && ok=0
check stop_kills_previous $ok
kill "$player" 2>/dev/null

exit $failed
