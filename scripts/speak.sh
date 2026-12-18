#!/bin/sh
# sayless: speaks a line with a free neural voice (edge-tts), the Mac voice as fallback.
#
#   speak.sh say    stop what is playing, then speak $SAYLESS_TEXT in the background
#   speak.sh stop   stop what is playing
#
# Environment:
#   SAYLESS_DIR       working folder (default ~/.claude/sayless): last.txt, last.voice, last.mp3, pid, error.log
#   SAYLESS_TEXT      what to say
#   SAYLESS_VOICE     edge-tts voice, e.g. it-IT-IsabellaNeural
#   SAYLESS_RATE      edge-tts rate, e.g. +0% or -10%
#   SAYLESS_MACVOICE  voice for the Mac fallback (`say -v`); empty = system voice

dir="${SAYLESS_DIR:-$HOME/.claude/sayless}"
fallback_voice=en-US-AvaMultilingualNeural

stop_previous() {
  [ -f "$dir/pid" ] || return 0
  p=$(cat "$dir/pid" 2>/dev/null)
  rm -f "$dir/pid"
  [ -n "$p" ] || return 0
  # Kill the chain first, so it cannot move on to a fallback, then what it started.
  children=$(pgrep -P "$p" 2>/dev/null)
  kill "$p" 2>/dev/null
  for c in $children; do kill "$c" 2>/dev/null; done
  return 0
}

# Makes last.mp3 with edge-tts. $1 = edge | latest, $2 = voice.
make_mp3() {
  rm -f "$mp3"
  case "$1" in
    edge)
      if command -v edge-tts >/dev/null 2>&1; then
        edge-tts --voice "$2" --rate="$rate" -f "$txt" --write-media "$mp3" 2>>"$log" || return 1
      elif command -v uvx >/dev/null 2>&1; then
        uvx --quiet edge-tts --voice "$2" --rate="$rate" -f "$txt" --write-media "$mp3" 2>>"$log" || return 1
      else
        echo "sayless: neither edge-tts nor uv is installed; using the Mac voice" >>"$log"
        return 127
      fi
      ;;
    latest)
      command -v uvx >/dev/null 2>&1 || return 127
      uvx --quiet edge-tts@latest --voice "$2" --rate="$rate" -f "$txt" --write-media "$mp3" 2>>"$log" || return 1
      ;;
  esac
  [ -s "$mp3" ]
}

# The chain, run in the background: the voice asked for, the same with the newest
# edge-tts, a multilingual voice, then the Mac voice.
run_chain() {
  # Where uv and Homebrew usually live, for an engine started with a short PATH.
  PATH="$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
  txt="$dir/last.txt"
  mp3="$dir/last.mp3"
  log="$dir/error.log"
  : >"$log"
  voice="${SAYLESS_VOICE:-$fallback_voice}"
  rate="${SAYLESS_RATE:-+0%}"
  if make_mp3 edge "$voice" || make_mp3 latest "$voice" || make_mp3 edge "$fallback_voice"; then
    afplay "$mp3" 2>>"$log"
  elif [ -n "$SAYLESS_MACVOICE" ]; then
    say -v "$SAYLESS_MACVOICE" -f "$txt" 2>>"$log"
  else
    say -f "$txt" 2>>"$log"
  fi
}

case "$1" in
  say)
    mkdir -p "$dir"
    stop_previous
    [ -n "$SAYLESS_TEXT" ] || exit 0
    printf '%s\n' "$SAYLESS_TEXT" >"$dir/last.txt"
    printf '%s\n' "$SAYLESS_VOICE" >"$dir/last.voice"
    SAYLESS_DIR="$dir" nohup /bin/sh "$0" _run >/dev/null 2>&1 &
    echo $! >"$dir/pid"
    ;;
  stop)
    stop_previous
    ;;
  _run)
    run_chain
    # Forget the pid only if it is still ours (a newer line may have replaced it).
    [ "$(cat "$dir/pid" 2>/dev/null)" = "$$" ] && rm -f "$dir/pid"
    ;;
  *)
    echo "usage: speak.sh say|stop" >&2
    exit 2
    ;;
esac
exit 0
