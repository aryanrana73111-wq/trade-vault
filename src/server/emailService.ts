import { adminAuth, adminDb } from './firebaseAdmin';
import type {
  Arena,
  CompetitionEmailDeliveryStatus,
  CompetitionEmailDispatchResult,
  CompetitionEmailStatus,
  CompetitionEventType,
  PrivacyMode,
} from '../types';

export interface EmailDispatchPayload {
  eventId: string;
  competitionId: string;
  competitionName: string;
  tradeId?: string;
  actorUid: string;
  actorName: string;
  type: CompetitionEventType;
  title: string;
  message: string;
  link?: string;
  symbol?: string;
  direction?: 'buy' | 'sell';
  affectedUid?: string;
  notifyAffectedEvenIfOptedOut?: boolean;
  winnerUserId?: string;
  privacyMode?: PrivacyMode;
  createdAt?: number;
}

const processedEmailEvents = new Map<string, { sentCount: number; failedCount: number; createdAt: number }>();
let cachedIamAvailable: boolean | null = null;

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function resolveProviderConfig(): {
  provider: 'resend' | 'sendgrid' | 'none';
  apiKey: string;
  sender: string;
  missingFields: string[];
  configured: boolean;
} {
  const envProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const sendgridKey = (process.env.SENDGRID_API_KEY || '').trim();
  const sender = (process.env.EMAIL_FROM || '').trim();

  let provider: 'resend' | 'sendgrid' | 'none' = 'none';
  let apiKey = '';

  if (envProvider === 'resend' && resendKey) {
    provider = 'resend';
    apiKey = resendKey;
  } else if (envProvider === 'sendgrid' && sendgridKey) {
    provider = 'sendgrid';
    apiKey = sendgridKey;
  } else if (resendKey) {
    provider = 'resend';
    apiKey = resendKey;
  } else if (sendgridKey) {
    provider = 'sendgrid';
    apiKey = sendgridKey;
  }

  const missingFields: string[] = [];
  if (provider === 'none') {
    missingFields.push('RESEND_API_KEY or SENDGRID_API_KEY');
  }
  if (!sender) {
    missingFields.push('EMAIL_FROM');
  }

  return {
    provider,
    apiKey,
    sender,
    missingFields,
    configured: provider !== 'none' && Boolean(apiKey) && Boolean(sender),
  };
}

export async function getEmailServiceStatus(): Promise<CompetitionEmailStatus> {
  const cfg = resolveProviderConfig();
  let iamAvailable = cachedIamAvailable ?? false;

  if (cachedIamAvailable === null) {
    try {
      await adminDb.collection('arenas').limit(1).get();
      iamAvailable = true;
      cachedIamAvailable = true;
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
        iamAvailable = false;
        cachedIamAvailable = false;
      } else {
        iamAvailable = true;
      }
    }
  }

  const ready = cfg.configured && iamAvailable;
  const warning = !cfg.configured
    ? `Missing environment configuration: ${cfg.missingFields.join(', ')}.`
    : !iamAvailable
    ? 'Firebase Admin IAM access unavailable on this server for email preference lookup.'
    : undefined;

  return {
    providerConfigured: cfg.configured,
    provider: cfg.provider,
    iamAvailable,
    missingFields: cfg.missingFields,
    senderConfigured: Boolean(cfg.sender),
    fromAddressConfigured: Boolean(cfg.sender),
    status: ready ? 'Ready' : 'Requires Email Configuration',
    warning,
  };
}

export function maskCompetitionEventForPrivacy(
  privacyMode: PrivacyMode | string | undefined,
  payload: Pick<EmailDispatchPayload, 'actorName' | 'competitionName' | 'title' | 'message' | 'type' | 'symbol' | 'direction'>
): { subject: string; summary: string } {
  const mode = String(privacyMode || 'Standard').toLowerCase();
  const compName = payload.competitionName || 'TradeVault Competition';

  if (mode === 'minimal' || mode === 'private') {
    return {
      subject: `[${compName}] ${payload.title}`,
      summary: `New ${payload.type.replace(/_/g, ' ').toLowerCase()} activity was recorded by ${payload.actorName} in ${compName}. Open TradeVault to inspect permitted details.`,
    };
  }

  if (mode === 'selective') {
    const cleanMsg = payload.message.replace(/\$[-+]?\d[\d,.]*/g, '[Amount Masked]');
    return {
      subject: `[${compName}] ${payload.title}`,
      summary: cleanMsg,
    };
  }

  return {
    subject: `[${compName}] ${payload.title}`,
    summary: payload.message,
  };
}

function buildEmailHtml(params: {
  competitionName: string;
  title: string;
  summary: string;
  actorName: string;
  eventType: CompetitionEventType;
  actionUrl: string;
  settingsUrl: string;
}): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  return `
  <div style="font-family:Inter,system-ui,-apple-system,sans-serif;background:#090A0C;color:#F8FAFC;padding:32px 16px;">
    <div style="max-width:560px;margin:0 auto;background:#17191D;border:1px solid #262A30;border-radius:16px;padding:24px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#F5C451;margin-bottom:8px;">
        TradeVault Competition Arena • ${escape(params.eventType.replace(/_/g, ' '))}
      </div>
      <h1 style="margin:0 0 12px 0;font-size:20px;line-height:1.3;color:#FFFFFF;">
        ${escape(params.title)}
      </h1>
      <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#CBD5E1;">
        ${escape(params.summary)}
      </p>
      <div style="padding:12px 14px;border-radius:12px;background:#111317;border:1px solid #262A30;margin-bottom:20px;font-size:12px;color:#94A3B8;">
        <div><strong style="color:#E2E8F0;">Competition:</strong> ${escape(params.competitionName)}</div>
        <div style="margin-top:4px;"><strong style="color:#E2E8F0;">Actor:</strong> ${escape(params.actorName)}</div>
      </div>
      <a href="${escape(params.actionUrl)}" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#F5C451;color:#090A0C;font-weight:700;font-size:13px;text-decoration:none;">
        Open Competition Workspace
      </a>
      <p style="margin:22px 0 0 0;padding-top:14px;border-top:1px solid #262A30;font-size:11px;color:#64748B;">
        You are receiving this automatic alert as an active participant in this competition.
        Manage your global notification preferences anytime in <a href="${escape(params.settingsUrl)}" style="color:#94A3B8;">Settings &rarr; Notifications</a>.
      </p>
    </div>
  </div>`;
}

async function sendViaProvider(
  cfg: ReturnType<typeof resolveProviderConfig>,
  to: string,
  subject: string,
  textBody: string,
  htmlBody: string
): Promise<{ ok: boolean; statusCode: number; errorMessage?: string; retryable: boolean }> {
  const maxAttempts = 3;
  let lastError = 'Unknown delivery failure';
  let lastCode = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      let response: globalThis.Response;

      if (cfg.provider === 'resend') {
        response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: cfg.sender,
            to: [to],
            subject,
            text: textBody,
            html: htmlBody,
          }),
        });
      } else {
        response = await fetch('https://api.sendgrid.com/v3/mail/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: to }] }],
            from: { email: cfg.sender },
            subject,
            content: [
              { type: 'text/plain', value: textBody },
              { type: 'text/html', value: htmlBody },
            ],
          }),
        });
      }

      lastCode = response.status;
      if (response.ok) {
        return { ok: true, statusCode: response.status, retryable: false };
      }

      const bodyText = await response.text().catch(() => '');
      lastError = bodyText || `HTTP ${response.status}`;

      // Stop retrying on 4xx client/address validation failures (except 429 rate-limit)
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        return { ok: false, statusCode: response.status, errorMessage: lastError, retryable: false };
      }
    } catch (err: any) {
      lastError = err?.message || 'Network failure during email send';
      lastCode = 503;
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 250));
    }
  }

  return { ok: false, statusCode: lastCode || 500, errorMessage: lastError, retryable: true };
}

async function resolveUserEmailAndSuppressionServerSide(uid: string): Promise<{
  email: string;
  globallySuppressed: boolean;
}> {
  let resolvedEmail = '';
  let globallySuppressed = false;

  try {
    const userDoc = await adminDb.collection('users').doc(uid).get();
    if (userDoc.exists) {
      const data = (userDoc.data() || {}) as Record<string, any>;
      if (
        data.globalEmailSuppressed === true ||
        data.emailSuppressed === true ||
        data.emailUnsubscribed === true ||
        data.unsubscribedFromEmails === true ||
        data.emailBounced === true ||
        data.emailNotificationsEnabled === false
      ) {
        globallySuppressed = true;
      }
      if (typeof data.email === 'string' && isValidEmail(data.email)) {
        resolvedEmail = data.email.trim();
      }
    }
  } catch {
    // Fallback to Firebase Auth record below
  }

  try {
    const userRecord = await adminAuth.getUser(uid);
    if (userRecord.disabled) {
      globallySuppressed = true;
    }
    if (!resolvedEmail && userRecord.email && isValidEmail(userRecord.email)) {
      resolvedEmail = userRecord.email.trim();
    }
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
      cachedIamAvailable = false;
    }
  }

  return {
    email: resolvedEmail,
    globallySuppressed,
  };
}

export async function dispatchCompetitionEmails(
  payload: EmailDispatchPayload
): Promise<CompetitionEmailDispatchResult> {
  const { eventId, competitionId, actorUid } = payload;
  if (!eventId || !competitionId) {
    return {
      success: false,
      providerConfigured: false,
      status: 'Failed',
      sentCount: 0,
      failedCount: 0,
      suppressedCount: 0,
      message: 'Missing eventId or competitionId.',
    };
  }

  if (processedEmailEvents.has(eventId)) {
    const prev = processedEmailEvents.get(eventId)!;
    return {
      success: true,
      providerConfigured: true,
      status: prev.sentCount > 0 ? 'Sent' : 'Suppressed by Preference',
      sentCount: prev.sentCount,
      failedCount: prev.failedCount,
      suppressedCount: 0,
      deduplicated: true,
    };
  }

  const cfg = resolveProviderConfig();
  if (!cfg.configured) {
    return {
      success: false,
      providerConfigured: false,
      iamAvailable: cachedIamAvailable ?? false,
      status: 'Requires Email Configuration',
      sentCount: 0,
      failedCount: 0,
      suppressedCount: 0,
      message: `Email delivery unavailable until ${cfg.missingFields.join(' and ')} are configured on the server.`,
    };
  }

  try {
    // Deduplicate against persistent Firestore outbox if Admin Firestore is accessible
    const existingOutboxSnap = await adminDb
      .collection('arenas')
      .doc(competitionId)
      .collection('email_outbox')
      .doc(eventId)
      .get();

    if (existingOutboxSnap.exists && existingOutboxSnap.data()?.status === 'Sent') {
      return {
        success: true,
        providerConfigured: true,
        iamAvailable: true,
        status: 'Sent',
        sentCount: Number(existingOutboxSnap.data()?.sentCount || 0),
        failedCount: 0,
        suppressedCount: 0,
        deduplicated: true,
      };
    }

    const arenaSnap = await adminDb.collection('arenas').doc(competitionId).get();
    if (!arenaSnap.exists) {
      return {
        success: false,
        providerConfigured: true,
        iamAvailable: true,
        status: 'Failed',
        sentCount: 0,
        failedCount: 0,
        suppressedCount: 0,
        message: 'Competition not found.',
      };
    }

    const arena = arenaSnap.data() as Arena;
    const isAuthorizedActor =
      actorUid === 'system' ||
      arena.ownerId === actorUid ||
      arena.members?.[actorUid]?.status === 'accepted';
    if (!isAuthorizedActor) {
      return {
        success: false,
        providerConfigured: true,
        iamAvailable: true,
        status: 'Failed',
        sentCount: 0,
        failedCount: 0,
        suppressedCount: 0,
        message: 'Forbidden: Actor is not an active participant or host of this competition.',
      };
    }

    const isWinnerBroadcast =
      payload.type === 'FINAL_WINNER' || String(payload.type) === 'COMPETITION_COMPLETED';

    const candidateUids = new Set<string>();
    Object.values(arena.members || {}).forEach((m) => {
      if (!m || !m.userId) return;
      if (m.status !== 'accepted') return;
      if (m.isDisqualified || m.complianceStatus === 'DISQUALIFIED') return;
      candidateUids.add(m.userId);
    });

    if (isWinnerBroadcast) {
      if (
        payload.winnerUserId &&
        arena.members?.[payload.winnerUserId]?.status === 'accepted' &&
        !arena.members?.[payload.winnerUserId]?.isDisqualified &&
        arena.members?.[payload.winnerUserId]?.complianceStatus !== 'DISQUALIFIED'
      ) {
        candidateUids.add(payload.winnerUserId);
      }
    } else if (payload.affectedUid && payload.notifyAffectedEvenIfOptedOut) {
      candidateUids.add(payload.affectedUid);
    }

    const eligibleUids = Array.from(candidateUids).filter((uid) => {
      if (isWinnerBroadcast) return true;
      if (uid === actorUid) {
        return Boolean(payload.affectedUid && payload.notifyAffectedEvenIfOptedOut && uid === payload.affectedUid);
      }
      return true;
    });

    const finalRecipients: Array<{ uid: string; email: string }> = [];
    let suppressedCount = 0;

    for (const uid of eligibleUids) {
      const resolved = await resolveUserEmailAndSuppressionServerSide(uid);
      if (resolved.globallySuppressed || !resolved.email || !isValidEmail(resolved.email)) {
        suppressedCount++;
        continue;
      }
      finalRecipients.push({ uid, email: resolved.email });
    }

    if (finalRecipients.length === 0) {
      processedEmailEvents.set(eventId, { sentCount: 0, failedCount: 0, createdAt: Date.now() });
      await adminDb
        .collection('arenas')
        .doc(competitionId)
        .collection('email_outbox')
        .doc(eventId)
        .set(
          {
            eventId,
            competitionId,
            type: payload.type,
            status: 'Suppressed',
            provider: cfg.provider,
            sentCount: 0,
            failedCount: 0,
            suppressedCount,
            processedAt: Date.now(),
          },
          { merge: true }
        )
        .catch(() => {});

      return {
        success: true,
        providerConfigured: true,
        iamAvailable: true,
        status: 'Suppressed',
        sentCount: 0,
        failedCount: 0,
        suppressedCount,
      };
    }

    const baseAppUrl = (process.env.APP_URL || '').replace(/\/+$/, '') || 'https://tradevault.app';
    const actionPath = payload.link || `/competitions/${competitionId}/overview`;
    const actionUrl = actionPath.startsWith('http') ? actionPath : `${baseAppUrl}${actionPath}`;
    const settingsUrl = `${baseAppUrl}/settings?tab=notifications`;

    const masked = maskCompetitionEventForPrivacy(payload.privacyMode || arena.privacyMode, {
      actorName: payload.actorName,
      competitionName: payload.competitionName || arena.name,
      title: payload.title,
      message: payload.message,
      type: payload.type,
      symbol: payload.symbol,
      direction: payload.direction,
    });

    const htmlBody = buildEmailHtml({
      competitionName: payload.competitionName || arena.name,
      title: payload.title,
      summary: masked.summary,
      actorName: payload.actorName,
      eventType: payload.type,
      actionUrl,
      settingsUrl,
    });

    const textBody = `${payload.title}\n\n${masked.summary}\n\nCompetition: ${
      payload.competitionName || arena.name
    }\nOpen: ${actionUrl}`;

    let sentCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    for (const rec of finalRecipients) {
      if (!isValidEmail(rec.email)) {
        failedCount++;
        errors.push(`Invalid email format for ${rec.uid}`);
        continue;
      }

      const sendResult = await sendViaProvider(cfg, rec.email, masked.subject, textBody, htmlBody);
      if (sendResult.ok) {
        sentCount++;
      } else {
        failedCount++;
        errors.push(sendResult.errorMessage || `HTTP ${sendResult.statusCode}`);
      }
    }

    const finalStatus: CompetitionEmailDeliveryStatus =
      sentCount > 0 ? 'Sent' : failedCount > 0 ? 'Failed' : 'Suppressed';

    processedEmailEvents.set(eventId, { sentCount, failedCount, createdAt: Date.now() });

    await adminDb
      .collection('arenas')
      .doc(competitionId)
      .collection('email_outbox')
      .doc(eventId)
      .set(
        {
          eventId,
          competitionId,
          type: payload.type,
          status: finalStatus,
          provider: cfg.provider,
          sentCount,
          failedCount,
          suppressedCount,
          processedAt: Date.now(),
          ...(errors.length > 0 ? { lastError: errors[0].slice(0, 300) } : {}),
        },
        { merge: true }
      )
      .catch(() => {});

    return {
      success: sentCount > 0 || failedCount === 0,
      providerConfigured: true,
      iamAvailable: true,
      status: finalStatus,
      sentCount,
      failedCount,
      suppressedCount,
      message: errors[0],
    };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
      cachedIamAvailable = false;
      return {
        success: false,
        providerConfigured: cfg.configured,
        iamAvailable: false,
        status: 'Requires Email Configuration',
        sentCount: 0,
        failedCount: 0,
        suppressedCount: 0,
        message: 'Firebase Admin SDK server IAM permissions are required to look up opted-in recipient emails securely.',
      };
    }

    return {
      success: false,
      providerConfigured: cfg.configured,
      status: 'Failed',
      sentCount: 0,
      failedCount: 1,
      suppressedCount: 0,
      message: msg || 'Unexpected error dispatching competition emails.',
    };
  }
}
