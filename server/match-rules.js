/** Additionne les scores signés (les scores négatifs doivent rester négatifs). */
function normalizeScore(value) {
  const score = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(score) ? score : 0
}

/** Calcul indépendant de la progression d'une partie, identique au mode local. */
export function totalsForResults(roundResults) {
  return roundResults.reduce(
    (totals, result) => totals.map((score, index) => score + normalizeScore(result.scores?.[index])),
    [0, 0],
  )
}

export function registerRoundResult(room, scores) {
  const normalizedScores = [normalizeScore(scores?.[0]), normalizeScore(scores?.[1])]
  const previousTotals = totalsForResults(room.roundResults)
  const totals = previousTotals.map((score, index) => score + normalizedScores[index])
  room.roundResults.push({
    round: room.roundResults.length + 1,
    scores: normalizedScores,
    totals: [...totals],
  })

  const roundsOver = room.config.endMode === 'rounds' && room.roundResults.length >= room.config.targetRounds
  const pointsOver = room.config.endMode === 'points' && totals.some((score) => score >= room.config.targetPoints)
  room.matchOver = roundsOver || pointsOver
  room.winner = null

  if (!room.matchOver) return { totals, matchOver: false, winner: null }

  if (room.config.endMode === 'points') {
    const reached = totals.map((score) => score >= room.config.targetPoints)
    // Le premier à atteindre la limite perd. Si les deux la franchissent sur
    // la même manche, le plus petit total gagne ; une égalité reste une égalité.
    if (reached[0] && !reached[1]) room.winner = 1
    else if (reached[1] && !reached[0]) room.winner = 0
    else if (totals[0] < totals[1]) room.winner = 0
    else if (totals[1] < totals[0]) room.winner = 1
  } else {
    if (totals[0] < totals[1]) room.winner = 0
    else if (totals[1] < totals[0]) room.winner = 1
  }

  return { totals, matchOver: room.matchOver, winner: room.winner }
}
