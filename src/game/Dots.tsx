import type { CSSProperties } from 'react'
import {
  boxName, boxesOfLine, describeLine, dotsScores, horizontalLine, other, sizeOfDots, verticalLine, type Player,
} from './dotsRules'
import { C4_PALETTE, defaultColorsOrdered, defaultGameColors, similarColors } from './connect4'
import { DOTS } from './dotsMatch'
import { MatchScreen } from './MatchScreen'
import { OptionButtons } from './OptionButtons'
import { ScoreStrip } from './ScoreStrip'
import { useMatch, type MatchProps } from './useMatch'

// The Dots & Boxes board. The match around it (turns, wins, the computer,
// undo) is useMatch and MatchScreen, shared with the other board games.

// The board is drawn on a grid of 11 x 11 slots: dots on the even/even
// crossings, line buttons on the even-odd (horizontal) and odd-even
// (vertical) slots, and the squares on the odd/odd slots. The dot tracks
// are a fixed width; the square tracks between them share the rest, and the
// square board keeps the squares square.
const boardTemplate = (size: number, track: number) => `repeat(${size}, ${track}px minmax(0, 1fr)) ${track}px`

type DotsBoardStyle = CSSProperties & { '--track': string; '--squares': number }

export default function Dots(props: MatchProps) {
  const match = useMatch(DOTS, props)
  const { me, partner, view, vsComputer, myPlayer, myTurn, rivalName, options, difficulty, play } = match
  const scores = view ? dotsScores(view) : null
  const size = view ? sizeOfDots(view) : 5

  // Line colors: the two people's Calbud colors, or the palette pair when
  // theirs are too similar to tell apart — the same rule Connect Four plays
  // by. Against the computer you keep your own color and the computer takes
  // the first palette color that is easy to tell apart from yours.
  const [calbudA, calbudB] = defaultGameColors(me.color, partner.color)
  const lineColor = (player: Player): string => {
    if (vsComputer) {
      if (player === 0) return me.color
      return C4_PALETTE.find((color) => !similarColors(me.color, color)) ?? C4_PALETTE[0]
    }
    // Player 0 is player_one, which is not always "me": order the default
    // pair by who created the row so each person's lines stay their color.
    return defaultColorsOrdered(myPlayer === 0, calbudA, calbudB)[player]
  }

  // What just happened, from the row's last line: your move and the
  // opponent's move read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!view || !move) return view?.rules === 'fewest' ? 'Fewest squares wins. Taking one makes you go again' : 'Complete the fourth side of a square to take it — and go again'
    const who = move.player === myPlayer ? 'You' : rivalName
    if (!move.captured) return `${who} drew a line`
    // The squares the line just completed: owned by the mover now, and a
    // completed square always carries all four of its lines, so these are
    // exactly the ones this line took.
    const taken = boxesOfLine(move.line, size).filter((box) => view.boxes[box] === (move.player === 0 ? 1 : 2))
    const names = taken.map((box) => boxName(box, size)).join(' and ')
    const again = view.status === 'playing' && move.player === view.turn ? (move.player === myPlayer ? ' — go again!' : ' and goes again') : ''
    return `${who} took ${names}${again}`
  })()

  const pickers = (
    <>
      <OptionButtons
        label="Board"
        value={options.shown.size}
        options={[{ value: 4, label: '4 × 4' }, { value: 5, label: '5 × 5' }, { value: 7, label: '7 × 7' }]}
        onPick={(size) => { options.pick({ ...options.shown, size }) }}
        disabled={options.locked}
      />
      <OptionButtons
        label="Mode"
        value={options.shown.rules}
        options={[{ value: 'most', label: 'Most squares' }, { value: 'fewest', label: 'Fewest squares' }]}
        onPick={(rules) => { options.pick({ ...options.shown, rules }) }}
        disabled={options.locked}
        hint={[options.shown.rules === 'fewest' ? 'Fewest squares wins, so try not to finish any.' : 'Most squares wins when the board is full.', options.hint].filter(Boolean).join(' ')}
      />
    </>
  )

  // One slot of the board grid: a dot, a line button or a square.
  const across = 2 * size + 1
  const track = size === 7 ? 13 : 16
  const renderCell = (row: number, col: number) => {
    const key = row * across + col
    const evenRow = row % 2 === 0
    const evenCol = col % 2 === 0
    if (evenRow && evenCol) {
      // A dot on the crossing.
      return (
        <span key={key} className="flex items-center justify-center">
          <span aria-hidden="true" className="dots-dot w-[85%] h-[85%] rounded-full bg-game-dot" />
        </span>
      )
    }
    if (evenRow) {
      // A horizontal line: dot row row/2, gap (col-1)/2.
      const line = horizontalLine(row / 2, (col - 1) / 2, size)
      return renderLineButton(key, line, false)
    }
    if (evenCol) {
      // A vertical line: square row (row-1)/2, dot column col/2.
      const line = verticalLine((row - 1) / 2, col / 2, size)
      return renderLineButton(key, line, true)
    }
    // A square: row (row-1)/2, column (col-1)/2.
    const box = ((row - 1) / 2) * size + (col - 1) / 2
    const owner: Player | null = view && view.boxes[box] === 1 ? 0 : view && view.boxes[box] === 2 ? 1 : null
    // The square (or two) the last line completed gets the same cream ring
    // as the line itself.
    const last = view?.lastMove ?? null
    const justTaken = last !== null && last.captured && owner === last.player && boxesOfLine(last.line, size).includes(box)
    return (
      <span key={key} className="relative min-w-0 min-h-0">
        {owner !== null && (
          <span
            role="img"
            aria-label={`${boxName(box, size)}, ${owner === myPlayer ? 'yours' : `${rivalName}'s`}`}
            className={`absolute inset-[5%] rounded-[5px] ${justTaken ? 'c4-last' : 'c4-disc'}`}
            style={{ backgroundColor: lineColor(owner) }}
          />
        )}
      </span>
    )
  }

  const renderLineButton = (key: number, line: number, isVertical: boolean) => {
    const owner: Player | null = view && view.lines[line] === 1 ? 0 : view && view.lines[line] === 2 ? 1 : null
    const taken = owner !== null
    const isLast = view?.lastMove?.line === line
    const label = `${describeLine(line, size)}, ${taken ? `taken by ${owner === myPlayer ? 'you' : rivalName}` : myTurn ? 'available' : 'empty'}`
    return (
      <button
        key={key}
        type="button"
        disabled={taken || !myTurn}
        onClick={() => { void play(line) }}
        aria-label={label}
        // The tap class grows the target past the thin track, into the
        // neighbouring squares' cells (z-10 keeps the hit there).
        className={`group relative z-10 flex items-center justify-center w-full h-full outline-none ${isVertical ? 'dots-tap-v' : 'dots-tap-h'}`}>
        <span
          className={`rounded-full ${isVertical ? 'h-full w-1.5' : 'w-full h-1.5'} ${isLast ? 'c4-last' : taken ? 'c4-disc' : myTurn ? 'bg-white/60 group-hover:bg-white group-focus-visible:bg-white group-active:bg-white' : 'bg-white/60'}`}
          style={owner !== null ? { backgroundColor: lineColor(owner) } : undefined}
        />
      </button>
    )
  }

  return (
    <MatchScreen
      match={match}
      onBack={props.onBack}
      title="Dots & Boxes"
      longTitle
      about={{
        computer: 'A quick game of Dots & Boxes against the computer. Draw lines between the dots; complete the fourth side of a square to take it and go again. Wins here stay on this device and never count toward the household tallies.',
        partner: `Play Dots & Boxes with ${partner.display_name}. Draw lines between the dots; complete the fourth side of a square to take it and go again. Every move syncs to their phone right away.`,
      }}
      note="Completing a square buys another turn."
      difficultyNote={options.shown.rules === 'fewest'
        ? difficulty === 'chill' ? 'Avoids squares while it can.' : 'Avoids squares and tries to leave you no way out.'
        : difficulty === 'chill' ? 'Grabs any free square it spots.' : 'Takes free squares and never opens new ones for you.'}
      pickers={pickers}>
      {/* isolate: the lines' z-10 stays inside the board, below the bottom menu. */}
      {view && (
        <div className="isolate max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
          <div className="p-1">
            <div
              className="dots-board grid w-full aspect-square"
              style={{
                gridTemplateColumns: boardTemplate(size, track),
                gridTemplateRows: boardTemplate(size, track),
                '--track': `${track}px`,
                '--squares': size,
              } as DotsBoardStyle}>
              {Array.from({ length: across * across }, (_, i) => renderCell(Math.floor(i / across), i % across))}
            </div>
          </div>
          <ScoreStrip
            sides={[
              { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: <span className="w-3 h-3 rounded-sm c4-disc" style={{ backgroundColor: lineColor(myPlayer) }} /> },
              { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: <span className="w-3 h-3 rounded-sm c4-disc" style={{ backgroundColor: lineColor(other(myPlayer)) }} /> },
            ]}
            line={actionLine}
          />
        </div>
      )}
    </MatchScreen>
  )
}
