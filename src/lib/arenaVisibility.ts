import type { Arena, CompetitionVisibility } from '@/types';

/**
 * Resolves effective visibility of a competition.
 * Legacy competitions with undefined visibility are treated as 'private'
 * so private historical competitions are never exposed publicly by default.
 */
export function resolveCompetitionVisibility(arena?: Pick<Arena, 'visibility'> | null): CompetitionVisibility {
  return arena?.visibility === 'public' ? 'public' : 'private';
}

export function isUserParticipant(arena?: Pick<Arena, 'ownerId' | 'memberIds' | 'members'> | null, userId?: string | null): boolean {
  if (!arena || !userId) return false;
  if (arena.ownerId === userId) return true;
  if (Array.isArray(arena.memberIds) && arena.memberIds.includes(userId)) {
    const memberRecord = arena.members?.[userId];
    if (!memberRecord || memberRecord.status === 'accepted') {
      return true;
    }
  }
  const memberRecord = arena.members?.[userId];
  return Boolean(memberRecord && memberRecord.status === 'accepted');
}

export function canViewCompetition(
  arena?: Pick<Arena, 'visibility' | 'ownerId' | 'memberIds' | 'members'> | null,
  userId?: string | null
): boolean {
  if (!arena || !userId) return false;
  if (resolveCompetitionVisibility(arena) === 'public') return true;
  return isUserParticipant(arena, userId);
}

export function getVisibilityLabel(visibility?: CompetitionVisibility | null): 'Public' | 'Private' {
  return visibility === 'public' ? 'Public' : 'Private';
}

export function getVisibilityDescription(visibility?: CompetitionVisibility | null): string {
  return visibility === 'public'
    ? 'Visible to all TradeVault users.'
    : 'Visible only to the creator and authorized joined participants. Others must join using the invitation code.';
}
