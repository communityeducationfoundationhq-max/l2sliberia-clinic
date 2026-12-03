import { HttpError } from './http.js';

// Sends an SMS through Twilio when TWILIO_* environment variables are set.
// For local development only, SMS_DEV_ECHO=true returns the message to the
// caller instead of sending it. It is ignored on production deploys.

export function smsConfigured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID));
}

export function devEchoAllowed(deployContext) {
  return process.env.SMS_DEV_ECHO === 'true' && deployContext !== 'production';
}

export async function sendSms(to, body, { deployContext } = {}) {
  if (smsConfigured()) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const params = new URLSearchParams({ To: to, Body: body });
    if (process.env.TWILIO_MESSAGING_SERVICE_SID) params.set('MessagingServiceSid', process.env.TWILIO_MESSAGING_SERVICE_SID);
    else params.set('From', process.env.TWILIO_FROM);
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64'),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('SMS send failed', res.status, detail.slice(0, 300));
      throw new HttpError(502, 'We could not send the SMS right now. Please try again in a few minutes.');
    }
    return { sent: true };
  }
  if (devEchoAllowed(deployContext)) {
    console.log(`[SMS dev echo] to ${to}: ${body}`);
    return { sent: false, devEcho: body };
  }
  throw new HttpError(503, 'SMS is not set up on this server yet. Please contact the clinic on the 9898 toll-free line.');
}
