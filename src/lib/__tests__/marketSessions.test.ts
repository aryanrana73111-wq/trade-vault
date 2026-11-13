import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getGlobalMarketSessionsState,
  getGlobalMarketTimelineState,
  getSessionScheduleStatus,
  getZonedDateParts,
  MARKET_SESSION_CONFIGS,
  MarketSessionId,
  zonedTimeToUtc,
} from '../marketSessions';

function getConfig(id: MarketSessionId) {
  const cfg = MARKET_SESSION_CONFIGS.find((c) => c.id === id);
  assert.ok(cfg, `Expected config "${id}" to exist`);
  return cfg;
}

function findSession(now: Date, id: MarketSessionId) {
  const state = getGlobalMarketSessionsState(now);
  const session = state.sessions.find((s) => s.id === id);
  assert.ok(session, `Expected session "${id}" to exist`);
  return { state, session };
}

describe('Global Market Sessions 4-Session Engine', () => {
  it('defines Sydney, Tokyo (Asian), London, and New York with official local trading hours and isolated session colors', () => {
    const byId = Object.fromEntries(MARKET_SESSION_CONFIGS.map((c) => [c.id, c]));

    assert.equal(MARKET_SESSION_CONFIGS.length, 4);

    assert.equal(byId.sydney.timeZone, 'Australia/Sydney');
    assert.equal(byId.sydney.openHour, 8);
    assert.equal(byId.sydney.closeHour, 17);
    assert.equal(byId.sydney.color, '#38BDF8');

    assert.equal(byId.tokyo.timeZone, 'Asia/Tokyo');
    assert.equal(byId.tokyo.openHour, 9);
    assert.equal(byId.tokyo.closeHour, 18);
    assert.equal(byId.tokyo.color, '#A78BFA');

    assert.equal(byId.london.timeZone, 'Europe/London');
    assert.equal(byId.london.openHour, 8);
    assert.equal(byId.london.closeHour, 17);
    assert.equal(byId.london.color, '#22C55E');

    assert.equal(byId.new_york.timeZone, 'America/New_York');
    assert.equal(byId.new_york.openHour, 8);
    assert.equal(byId.new_york.closeHour, 17);
    assert.equal(byId.new_york.color, '#F59E0B');
  });

  it('normalizes timezone abbreviations including JST, AEDT/AEST, GMT/BST, EST/EDT', () => {
    const janJst = getZonedDateParts(new Date('2026-01-15T03:00:00Z'), 'Asia/Tokyo');
    assert.equal(janJst.timeZoneAbbr, 'JST');
    assert.equal(janJst.hour, 12);

    const janSyd = getZonedDateParts(new Date('2026-01-15T03:00:00Z'), 'Australia/Sydney');
    assert.equal(janSyd.timeZoneAbbr, 'AEDT');
    assert.equal(janSyd.hour, 14);

    const julSyd = getZonedDateParts(new Date('2026-07-15T03:00:00Z'), 'Australia/Sydney');
    assert.equal(julSyd.timeZoneAbbr, 'AEST');
    assert.equal(julSyd.hour, 13);
  });

  it('detects solo Sydney active session in winter late UTC evening (23:00 UTC)', () => {
    // Thu 2026-01-15 23:00 UTC = Fri 10:00 AEDT (Sydney open), Fri 08:00 JST (Tokyo closed), Thu 18:00 EST (NY closed)
    const now = new Date('2026-01-15T23:00:00Z');
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['Sydney']);
    assert.equal(state.isOverlap, false);
    assert.equal(state.noneOpen, false);
    assert.equal(state.headline, 'Sydney Session Active');

    const sydney = state.sessions.find((s) => s.id === 'sydney')!;
    assert.equal(sydney.isOpen, true);
    assert.equal(sydney.timeZoneAbbr, 'AEDT');
    assert.equal(sydney.utcWindowLabel, '21:00 – 06:00 UTC');
  });

  it('detects Sydney / Tokyo overlap during UTC early morning (03:00 UTC)', () => {
    const now = new Date('2026-01-15T03:00:00Z'); // 14:00 AEDT, 12:00 JST
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['Sydney', 'Tokyo']);
    assert.equal(state.isOverlap, true);
    assert.equal(state.overlapLabel, 'Sydney / Tokyo Overlap');
    assert.equal(state.headline, 'Sydney / Tokyo Overlap Active');
  });

  it('detects Tokyo-only active session after Sydney closes in winter (07:00 UTC)', () => {
    // 07:00 UTC = 18:00 AEDT (Sydney closed at 17:00), 16:00 JST (Tokyo open until 18:00 JST / 09:00 UTC)
    const now = new Date('2026-01-15T07:00:00Z');
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['Tokyo']);
    assert.equal(state.isOverlap, false);
    assert.equal(state.headline, 'Asian Session (Tokyo) Active');
  });

  it('detects Tokyo / London overlap during winter (08:30 UTC)', () => {
    const now = new Date('2026-01-15T08:30:00Z'); // 17:30 JST, 08:30 GMT
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['Tokyo', 'London']);
    assert.equal(state.isOverlap, true);
    assert.equal(state.overlapLabel, 'Tokyo / London Overlap');
    assert.equal(state.headline, 'Tokyo / London Overlap Active');
  });

  it('detects London-only active session in winter late morning (10:00 UTC)', () => {
    const now = new Date('2026-01-15T10:00:00Z'); // 19:00 JST, 10:00 GMT, 05:00 EST
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['London']);
    assert.equal(state.isOverlap, false);
    assert.equal(state.noneOpen, false);
    assert.equal(state.headline, 'London Session Active');
  });

  it('detects London / New York overlap in winter (14:30 UTC)', () => {
    const now = new Date('2026-01-15T14:30:00Z'); // 14:30 GMT, 09:30 EST
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['London', 'New York']);
    assert.equal(state.isOverlap, true);
    assert.equal(state.overlapLabel, 'London / New York Overlap');
    assert.equal(state.headline, 'London / New York Overlap Active');
  });

  it('detects New York-only active session after London close and before Sydney open in winter (18:30 UTC)', () => {
    const now = new Date('2026-01-15T18:30:00Z'); // 18:30 GMT, 13:30 EST, Fri 05:30 AEDT
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['New York']);
    assert.equal(state.isOverlap, false);
    assert.equal(state.headline, 'New York Session Active');
  });

  it('detects New York / Sydney overlap when Sydney operates in summer AEDT (21:30 UTC Jan)', () => {
    // 2026-01-15 21:30 UTC = Thu 16:30 EST (NY open), Fri 08:30 AEDT (Sydney open)
    const now = new Date('2026-01-15T21:30:00Z');
    const state = getGlobalMarketSessionsState(now);

    assert.deepEqual(state.activeNames, ['Sydney', 'New York']);
    assert.equal(state.isOverlap, true);
  });

  it('reports no major session open during the Southern-Winter rollover gap (21:30 UTC Jul)', () => {
    // 2026-07-15 21:30 UTC = Wed 17:30 EDT (NY closed at 21:00 UTC), Thu 07:30 AEST (Sydney opens at 08:00 AEST / 22:00 UTC)
    const now = new Date('2026-07-15T21:30:00Z');
    const state = getGlobalMarketSessionsState(now);

    assert.equal(state.noneOpen, true);
    assert.deepEqual(state.activeNames, []);
    assert.equal(state.isOverlap, false);
    assert.equal(state.headline, 'No major Forex session currently open.');
    assert.ok(state.nextMarketOpenSession);
    assert.equal(state.nextMarketOpenSession.id, 'sydney');
    assert.equal(state.nextMarketOpenSession.msUntilNextTransition, 30 * 60 * 1000);
    assert.equal(state.nextMarketOpenSession.nextTransitionCountdown, '30m');
  });

  it('reports all sessions closed on weekends and counts down to Sydney Monday open (Sunday 21:00 UTC in AEDT)', () => {
    const saturday = new Date('2026-01-17T15:00:00Z'); // Saturday
    const state = getGlobalMarketSessionsState(saturday);

    assert.equal(state.noneOpen, true);
    assert.equal(state.activeSessions.length, 0);
    assert.equal(state.headline, 'No major Forex session currently open.');
    assert.ok(state.nextMarketOpenSession);
    assert.equal(state.nextMarketOpenSession.id, 'sydney');
    // Sydney Monday 08:00 AEDT (UTC+11) = Sunday 2026-01-18 21:00 UTC = 30 hours after Saturday 15:00 UTC
    assert.equal(state.nextMarketOpenSession.msUntilNextTransition, 30 * 60 * 60 * 1000);
    assert.equal(state.nextMarketOpenSession.nextTransitionCountdown, '1d 6h');
  });

  it('keeps Tokyo unaffected by DST year-round while adjusting Sydney, London, and New York UTC windows', () => {
    const summerMorning = new Date('2026-07-15T07:30:00Z'); // 17:30 AEST (closed), 16:30 JST, 08:30 BST, 03:30 EDT
    const morningState = getGlobalMarketSessionsState(summerMorning);
    assert.deepEqual(morningState.activeNames, ['Tokyo', 'London']);

    const { session: sydney } = findSession(summerMorning, 'sydney');
    const { session: tokyo } = findSession(summerMorning, 'tokyo');
    const { session: london } = findSession(summerMorning, 'london');
    const { session: ny } = findSession(summerMorning, 'new_york');

    assert.equal(sydney.utcWindowLabel, '22:00 – 07:00 UTC');
    assert.equal(sydney.timeZoneAbbr, 'AEST');
    assert.equal(sydney.isOpen, false);

    assert.equal(tokyo.utcWindowLabel, '00:00 – 09:00 UTC');
    assert.equal(tokyo.timeZoneAbbr, 'JST');

    assert.equal(london.utcWindowLabel, '07:00 – 16:00 UTC');
    assert.equal(london.timeZoneAbbr, 'BST');
    assert.equal(london.isOpen, true);

    assert.equal(ny.utcWindowLabel, '12:00 – 21:00 UTC');
    assert.equal(ny.timeZoneAbbr, 'EDT');
    assert.equal(ny.isOpen, false);
  });

  it('handles US, UK, and Sydney DST transition weeks accurately', () => {
    const sydneyCfg = getConfig('sydney');
    const tokyoCfg = getConfig('tokyo');
    const londonCfg = getConfig('london');
    const nyCfg = getConfig('new_york');

    // US springs forward on 2026-03-08; UK still GMT until 2026-03-29
    const afterUsSpringForward = new Date('2026-03-09T12:30:00Z');
    const londonMarch = getSessionScheduleStatus(londonCfg, afterUsSpringForward);
    const nyMarch = getSessionScheduleStatus(nyCfg, afterUsSpringForward);
    assert.equal(londonMarch.timeZoneAbbr, 'GMT');
    assert.equal(londonMarch.utcWindowLabel, '08:00 – 17:00 UTC');
    assert.equal(nyMarch.timeZoneAbbr, 'EDT');
    assert.equal(nyMarch.utcWindowLabel, '12:00 – 21:00 UTC');
    assert.equal(nyMarch.isOpen, true);

    // Sydney ends DST on 2026-04-05 (AEDT -> AEST); Tokyo stays 00:00 - 09:00 UTC
    const afterSydneyFallBack = new Date('2026-04-06T06:30:00Z'); // 16:30 AEST (open)
    const sydneyApril = getSessionScheduleStatus(sydneyCfg, afterSydneyFallBack);
    const tokyoApril = getSessionScheduleStatus(tokyoCfg, afterSydneyFallBack);
    assert.equal(sydneyApril.timeZoneAbbr, 'AEST');
    assert.equal(sydneyApril.utcWindowLabel, '22:00 – 07:00 UTC');
    assert.equal(sydneyApril.isOpen, true);
    assert.equal(tokyoApril.timeZoneAbbr, 'JST');
    assert.equal(tokyoApril.utcWindowLabel, '00:00 – 09:00 UTC');

    // Sydney restarts DST on 2026-10-04 (AEST -> AEDT)
    const afterSydneySpringForward = new Date('2026-10-05T21:30:00Z'); // Tue 08:30 AEDT
    const sydneyOct = getSessionScheduleStatus(sydneyCfg, afterSydneySpringForward);
    assert.equal(sydneyOct.timeZoneAbbr, 'AEDT');
    assert.equal(sydneyOct.utcWindowLabel, '21:00 – 06:00 UTC');
    assert.equal(sydneyOct.isOpen, true);

    // UK falls back on 2026-10-25; US stays on EDT until 2026-11-01
    const betweenFallBacks = new Date('2026-10-26T07:30:00Z');
    const londonLateOct = getSessionScheduleStatus(londonCfg, betweenFallBacks);
    const nyLateOct = getSessionScheduleStatus(nyCfg, betweenFallBacks);
    assert.equal(londonLateOct.timeZoneAbbr, 'GMT');
    assert.equal(londonLateOct.isOpen, false);
    assert.equal(nyLateOct.timeZoneAbbr, 'EDT');
    assert.equal(nyLateOct.utcWindowLabel, '12:00 – 21:00 UTC');
  });

  it('converts local session times back to exact UTC instants via zonedTimeToUtc', () => {
    // Sydney 08:00 in AEDT (Jan, UTC+11) = 21:00 prev day UTC; in AEST (Jul, UTC+10) = 22:00 prev day UTC
    assert.equal(
      zonedTimeToUtc(2026, 1, 15, 8, 0, 'Australia/Sydney').toISOString(),
      '2026-01-14T21:00:00.000Z'
    );
    assert.equal(
      zonedTimeToUtc(2026, 7, 15, 8, 0, 'Australia/Sydney').toISOString(),
      '2026-07-14T22:00:00.000Z'
    );

    // London 08:00 in GMT (Jan) = 08:00 UTC; in BST (Jul) = 07:00 UTC
    assert.equal(
      zonedTimeToUtc(2026, 1, 15, 8, 0, 'Europe/London').toISOString(),
      '2026-01-15T08:00:00.000Z'
    );
    assert.equal(
      zonedTimeToUtc(2026, 7, 15, 8, 0, 'Europe/London').toISOString(),
      '2026-07-15T07:00:00.000Z'
    );
  });

  it('projects 24h timeline tracks with midnight-wrapping segments for Sydney in UTC', () => {
    const wednesday = new Date('2026-07-15T14:00:00Z');
    const timeline = getGlobalMarketTimelineState(wednesday, 'UTC');

    assert.equal(timeline.tracks.length, 4);
    assert.equal(timeline.isWeekend, false);

    const sydneyTrack = timeline.tracks.find((t) => t.id === 'sydney')!;
    // In UTC (Jul: 22:00-07:00), Sydney wraps midnight and produces two segments: [00:00-07:00] and [22:00-24:00]
    assert.equal(sydneyTrack.segments.length, 2);
    assert.equal(sydneyTrack.segments[0].startMinute, 0);
    assert.equal(sydneyTrack.segments[0].endMinute, 420);
    assert.equal(sydneyTrack.segments[0].edge, 'end');
    assert.equal(sydneyTrack.segments[1].startMinute, 1320);
    assert.equal(sydneyTrack.segments[1].endMinute, 1440);
    assert.equal(sydneyTrack.segments[1].edge, 'start');

    // London / New York active overlap band at 14:00 UTC in summer (12:00 - 16:00 UTC)
    const activeLnNy = timeline.activeOverlaps.find(
      (o) => o.sessionIds.includes('london') && o.sessionIds.includes('new_york')
    );
    assert.ok(activeLnNy, 'Expected London / New York overlap to be active at 14:00 UTC');
    assert.equal(activeLnNy.startMinute, 720);
    assert.equal(activeLnNy.endMinute, 960);
  });
});
