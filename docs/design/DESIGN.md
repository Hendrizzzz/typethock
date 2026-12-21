# TypeThock design: key travel

Status: current
Last updated: 2026-12-22

The approved design lives in Claude Design (the "TypeThock redesign" canvas, with a
working typing prototype). This document records the rules the app follows.

## Idea

**Up is waiting, down is done.** Buttons, options, goal keys, and the drawn keyboard
are keycaps: a raised key is waiting, a pressed key is chosen or finished. Only things
you press move. Yellow marks one thing at a time: the next key, or the main button.
Nothing relies on color alone; every state also changes shape, weight, or wording.

## Typing comes first

The typing area was measured against Monkeytype, which many people find the easiest
to follow, and matches it where that helps:

- Words use Red Hat Mono, so every key moves the cursor the same distance.
- Typed letters are much darker than waiting ones (about 3.6:1 between them, close
  to Monkeytype's 3.7:1); waiting words still pass large-text contrast.
- One cursor glides from letter to letter (90 ms). Letters never move.
- Three lines; the active line stays second, and lines move by whole rows.
- While typing, the header and settings fade out and come back when the pointer moves.
- The drawn keyboard shows the next key. It fades away after ten quick keys (about
  45 wpm) and returns after a two-second pause, so beginners keep it and fast
  typists lose the distraction.
- Everyday English tests use the 200 most common words (4.2 letters on average,
  like Monkeytype's list). Key practice and the "Common words" pack use the wider
  list.

## Look

| Token | Light (Sage) | Dark (Forest) |
| --- | --- | --- |
| background | `#e8ece3` | `#1b372f` |
| text | `#1b372f` | `#eef3ec` |
| waiting words | `#6c7f74` | `#7c9886` |
| typed words | `#12291f` | `#f6faf4` |
| accent (one thing only) | `#f4c95f` | `#f4c95f` |
| mistakes | `#b23420` | `#ffa394` |

- Interface type: Onest. Words to type and code: Red Hat Mono. Both are self-hosted.
- Logo: a yellow T keycap beside a level wordmark.
- Charts draw each second, or each test, as a key seen from the side: taller is faster.

## Screens

- **Test:** test type, length, sound, and options in one row; the count, the words,
  and the drawn keyboard below. Options are a panel over the words (a sheet on phones).
  Changing how things look never restarts a test.
- **Results:** the score (accuracy instead, below 20 wpm or without a clock), what was
  typed, then the pace keys, the missed keys, and four plain stats. Pointing at a second
  or a key, tapping it, or using the arrow keys explains it in words.
- **Share:** a picture of the score, and a link that gives a friend the same words.
- **History:** days practiced this month (never a streak to lose), a daily goal, the
  calendar, "Today, about 3 minutes", "Am I getting better?", weak keys, and recent
  tests that open to their pace and missed keys.
- **First steps:** seven untimed rounds, one wrong key at a time, finger colors.
- **Choose your text:** packs (emails, stories, science, common words) or pasted text.
- **Account:** sign in or create an account on one page; theme, data, and
  "Clear this device" once signed in.

## Phones

Phones use their own keyboard, so the drawn one is hidden on touch screens up to
1100px wide. Tapping the words clears the header and settings away so the words sit at
the top, above the phone's keyboard. Results put the keys to practice before the chart.

## Accessibility

- Keyboard: every control is reachable; Tab moves on from the typing field to Restart
  and through the page, and Shift+Tab goes back. Escape closes panels before it
  restarts anything.
- The pace chart is a slider with a spoken description of each second.
- Reduced motion removes all movement, including the gliding cursor and key travel.
- Forced colors keep typed, wrong, and waiting letters distinct.
- Text can grow to 200% without overlap; switches and keys are sized in `rem`.
