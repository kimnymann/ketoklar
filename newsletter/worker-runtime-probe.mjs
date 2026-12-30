// Synthetic runtime probe only; no SNS or SES network calls.
import { X509Certificate, verify } from 'node:crypto';
import { Buffer } from 'node:buffer';
const cert = 'MIIDGTCCAgGgAwIBAgIUPKyLXepcQJILV+YZ9FVTF2U296gwDQYJKoZIhvcNAQELBQAwHDEaMBgGA1UEAwwRc3ludGhldGljLmludmFsaWQwHhcNMjYxMjI3MTMzODM4WhcNMjYxMjI4MTMzODM4WjAcMRowGAYDVQQDDBFzeW50aGV0aWMuaW52YWxpZDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoCggEBAMNs6LRLYnSXVwNrJWa64jarDVVdD+XsuQc5HmYuotH6bOJ1DKTqj816Wb7Fa7tjGnLK983rwZlHvMx6AeH2mzn/qXmtGI73LICr1U+ANSeZu5bHV4IOLYrItsdPV4u/OK5sg1xSkxjVNZQ++XPKj4OkluwD8chFFBfFrb2jIDff9lF5qYzy71ENkQ6nMadYPMHHLwd/R19tBWKql/We1KUKG//PIBXn7iQb5cmvVn44ItNOzFJ8yaFv1JvbDMtmeyFqCYPfL29BfHQSYD16u1xkLvEUQfFpJOSVugx/FFlhhuzi4ubanSD5ARkHVZuKpghy3nsMv7otnsZCKZsOUccCAwEAAaNTMFEwHQYDVR0OBBYEFPw5C/o5+XijCfqJqmnb2NtrhMUiMB8GA1UdIwQYMBaAFPw5C/o5+XijCfqJqmnb2NtrhMUiMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAEhxztqi09SRQIytb+dcyxmyI0+kiGfQpjNq0h0HoB3iu/27sWfTgmBIj2HUZWHDr2HPAYDQT8QFbk9Er/SLDEFgbZP3h2OOdJUWyfUwqO/HDUz+D7U1pmO0U7gcd/uABQDZsuBmBOvNovIc2zmaugVp1QDrwO6zet8oxWN3h8eGxLHSEveCj3u4nQJSgRqENKSN4IK//UbPDDPGUx/lDVjtrKdJ9Rg5EO1oNaIJn2z28AHW4EpMccnT96//WzfVMoMZ9evtaP7t8liMynm00oB5AT95Vs+XoumyETUPq3U9D9qUz/xVye4ebONXyMlyV/05Ko9YD0HoxkFvBYsau/8=';
const sig = 'CxEg/1KmtKIQ6hu/NC4i2vLpnCgxxQ6vit+MHoOJsLNZjMfy+zfwwdbmibgWRLkLYI7oP5s7oGtFzk9jQUdkXg1apl5Hpp/YsYGLEVrcmErc8f7dwMFIG6gOMvIP0m2eidR3HIhiXtEn/vSdkgS7m9ns64Ppk+xV+JJ70r2TFj1lQlLNzQ/jD/YmyPnFJsJ6TA1msYdpeHKMA4DxBQpvgcOX4GxLXCUQmBk1owrnlF3oqVta5VxmcIPbKFTOhtdS5zy2sKvAw5U1z2EhB8wiukE2MdjduDGqMJktLKGWvG34c7OGRbvNACsCrjLbB8ZYqqGDQIMQ1IfaBNhur4g7mw==';
export default {
  async fetch(request, env) {
    const reply = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
    });
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') return reply({error:'Method not allowed'},405);
    if (path === '/') return reply({service:'KetoKlar Newsletter',mode:'test',mailSending:false});
    if (path === '/crypto-health') {
      try {
        const key = new X509Certificate(Buffer.from(cert,'base64')).publicKey;
        const signature = Buffer.from(sig,'base64');
        const valid = verify('sha256',Buffer.from('KetoKlar runtime probe v1'),key,signature);
        const tampered = verify('sha256',Buffer.from('modified'),key,signature);
        const ok = valid && !tampered;
        return reply({crypto:ok?'ok':'error',validSignature:valid,tamperedRejected:!tampered,mailSending:false},ok?200:503);
      } catch { return reply({crypto:'unavailable',mailSending:false},503); }
    }
    if (path !== '/health') return reply({error:'Not found'},404);
    try {
      const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('subscribers','consent_versions','consent_events','action_tokens','issues','deliveries','webhook_events')").first();
      if (row?.n !== 7) return reply({status:'error',database:'not ready',mailSending:false},503);
      return reply({status:'ok',database:'ok',mailSending:false});
    } catch { return reply({status:'error',database:'unavailable',mailSending:false},503); }
  }
};
