import assert from 'node:assert/strict';
import {
  canViewCompetition,
  getVisibilityDescription,
  getVisibilityLabel,
  isUserParticipant,
  resolveCompetitionVisibility,
} from './arenaVisibility';
import type { Arena } from '../types';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

function makeVisibilityArena(overrides: Partial<Arena> = {}): Pick<Arena, 'visibility' | 'ownerId' | 'memberIds' | 'members'> {
  return {
    ownerId: 'host_1',
    memberIds: ['host_1', 'trader_2'],
    members: {
      host_1: {
        userId: 'host_1',
        joinedAt: 1000,
        status: 'accepted',
        role: 'owner',
        displayName: 'Host',
      },
      trader_2: {
        userId: 'trader_2',
        joinedAt: 2000,
        status: 'accepted',
        role: 'participant',
        displayName: 'Trader 2',
      },
    },
    ...overrides,
  };
}

console.log('Running Competition Visibility & Access Control Tests...');

test('Legacy competitions with undefined visibility resolve to private safely', () => {
  const legacyArena = makeVisibilityArena({ visibility: undefined });
  assert.equal(resolveCompetitionVisibility(legacyArena), 'private');
  assert.equal(getVisibilityLabel(undefined), 'Private');
});

test('Public competitions are viewable by non-participants when signed in', () => {
  const publicArena = makeVisibilityArena({ visibility: 'public' });
  assert.equal(resolveCompetitionVisibility(publicArena), 'public');
  assert.equal(canViewCompetition(publicArena, 'stranger_99'), true);
  assert.equal(canViewCompetition(publicArena, null), false);
});

test('Private competitions block non-participants and allow creator + accepted members', () => {
  const privateArena = makeVisibilityArena({ visibility: 'private' });
  assert.equal(canViewCompetition(privateArena, 'host_1'), true);
  assert.equal(canViewCompetition(privateArena, 'trader_2'), true);
  assert.equal(canViewCompetition(privateArena, 'stranger_99'), false);
  assert.equal(isUserParticipant(privateArena, 'stranger_99'), false);
});

test('Removed/rejected members lose participant visibility on private competitions', () => {
  const arena = makeVisibilityArena({
    visibility: 'private',
    memberIds: ['host_1'],
    members: {
      host_1: {
        userId: 'host_1',
        joinedAt: 1000,
        status: 'accepted',
        role: 'owner',
        displayName: 'Host',
      },
      trader_2: {
        userId: 'trader_2',
        joinedAt: 2000,
        status: 'rejected',
        role: 'participant',
        displayName: 'Removed Trader',
      },
    },
  });
  assert.equal(isUserParticipant(arena, 'trader_2'), false);
  assert.equal(canViewCompetition(arena, 'trader_2'), false);
});

test('Visibility descriptions reflect TradeVault public and private semantics', () => {
  assert.match(getVisibilityDescription('public'), /all TradeVault users/i);
  assert.match(getVisibilityDescription('private'), /invitation code/i);
});

console.log(`All ${passed} visibility & access tests passed.`);
