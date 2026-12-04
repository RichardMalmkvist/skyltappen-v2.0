const {createHash,randomBytes} = require('node:crypto');
const {EmailClient} = require('@azure/communication-email');
const {SENDER_ADDRESS} = require('./orderConfirmationEmail');
const {configuredPortalOrigin} = require('./httpSecurity');

const TOKEN_LIFETIME = 24 * 60 * 60 * 1000;
const RESEND_DELAY = 60 * 1000;
const digest = token => createHash('sha256').update(token).digest('hex');

function newVerification(now = Date.now()) {
  const token = randomBytes(32).toString('base64url');
  return {token, record:{digest:digest(token), issuedAt:now, expiresAt:now + TOKEN_LIFETIME}};
}

function verificationDigest(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) ? digest(token) : null;
}

function needsEmailVerification(user) {
  return !user.emailVerifiedAt && (user.emailVerificationRequired === true || user.status === 'pending');
}

function verificationMailer() {
  const origin = configuredPortalOrigin();
  const {ACS_CONNECTION_STRING} = process.env;
  if (!origin || !ACS_CONNECTION_STRING) return null;
  try {
    const client = new EmailClient(ACS_CONNECTION_STRING);
    return async (address, token) => {
      const link = new URL('/',origin);
      link.hash = new URLSearchParams({'bekrafta-epost':token}).toString();
      const mail = await client.beginSend({
        senderAddress:SENDER_ADDRESS,
        recipients:{to:[{address}]},
        content:{
          subject:'Bekräfta din e-postadress för JSF Flow',
          plainText:`Öppna länken för att bekräfta din e-postadress och välja lösenord. Länken är giltig i 24 timmar.\n\n${link.href}\n\nEn administratör granskar sedan din ansökan. Om du inte har ansökt om konto kan du bortse från mejlet.`,
        },
      });
      const result = await mail.pollUntilDone();
      if (result.status !== 'Succeeded') throw new Error('Verification email delivery failed');
    };
  } catch { return null; }
}

module.exports = {newVerification,verificationDigest,needsEmailVerification,verificationMailer,RESEND_DELAY};
