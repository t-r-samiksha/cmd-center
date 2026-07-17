import { DAILY_POINTS_GOAL } from '@/lib/taskMomentumStats';

export interface MotivationContext {
  pointsToday: number;
  progressMoves: number;
  completedToday: number;
  streak: number;
  firstName?: string;
  goalReached?: boolean;
}

export function getMotivationMessage(ctx: MotivationContext): string {
  const name = ctx.firstName?.trim() || 'yaar';

  if (ctx.goalReached || ctx.pointsToday >= DAILY_POINTS_GOAL) {
    return `${DAILY_POINTS_GOAL} pts goal hit — ${name}, aaj ka target done! 🏆`;
  }

  if (ctx.pointsToday === 0) {
    if (ctx.streak > 0) {
      return `${name}, aaj thoda push karo — ${ctx.streak} din ka streak tootna mat do.`;
    }
    return `${name}, ek task aage badhao — points yahan dikhenge.`;
  }

  if (ctx.streak >= 7) {
    return `${ctx.streak} din streak! ${name}, consistency on point hai.`;
  }

  if (ctx.streak >= 3) {
    return `${ctx.streak} din se chal raha hai — momentum mat chhodo, ${name}.`;
  }

  if (ctx.completedToday >= 2) {
    return `${ctx.completedToday} tasks done aaj — ${ctx.pointsToday} pts, badhiya chal raha hai ${name}!`;
  }

  if (ctx.pointsToday >= DAILY_POINTS_GOAL - 2) {
    return `${ctx.pointsToday} pts — bas ${DAILY_POINTS_GOAL - ctx.pointsToday} aur, goal paas hai ${name}!`;
  }

  if (ctx.pointsToday >= 8) {
    return `${ctx.pointsToday} pts aaj — full power mode, ${name}!`;
  }

  if (ctx.pointsToday >= 4) {
    return `${ctx.pointsToday} pts bank ho chuke — keep going ${name}.`;
  }

  if (ctx.progressMoves >= 2) {
    return `Tasks aage badh rahe hain — ${ctx.progressMoves} moves aaj, nice ${name}.`;
  }

  if (ctx.pointsToday >= 1) {
    return `Shuruwat badhiya hai ${name} — ${ctx.pointsToday} pt${ctx.pointsToday > 1 ? 's' : ''} already.`;
  }

  return `Chalo ${name}, aaj ka pehla point le aao.`;
}
