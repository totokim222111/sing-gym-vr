// Leave fractional points intact for rankings. All player-facing totals match the HUD.
const integerScore = new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
export function scoreText(points:number) {
  return integerScore.format(Math.round(points));
}
