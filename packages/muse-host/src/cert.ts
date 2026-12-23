/**
 * Pure Node.js self-signed X.509 v3 RSA-2048 certificate generator (no external openssl binary).
 * Works identically on Windows and Linux.
 */
import { createSign, generateKeyPairSync, randomBytes, X509Certificate } from 'node:crypto';
import { normalizeFingerprint } from './ws';

function derLen(len: number): Buffer {
  if (len < 128) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTag(0x31, Buffer.concat(items));
}

function derInt(buf: Buffer): Buffer {
  let b = buf;
  while (b.length > 1 && b[0] === 0 && (b[1] & 0x80) === 0) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return derTag(0x02, b);
}

function derBitString(buf: Buffer): Buffer {
  return derTag(0x03, Buffer.concat([Buffer.from([0]), buf]));
}

function derOid(oid: number[]): Buffer {
  const out: number[] = [oid[0] * 40 + oid[1]];
  for (let i = 2; i < oid.length; i++) {
    let v = oid[i];
    if (v < 128) {
      out.push(v);
    } else {
      const tmp: number[] = [];
      while (v > 0) {
        tmp.unshift((v & 0x7f) | (tmp.length ? 0x80 : 0));
        v >>= 7;
      }
      out.push(...tmp);
    }
  }
  return derTag(0x06, Buffer.from(out));
}

function derUtf8(s: string): Buffer {
  return derTag(0x0c, Buffer.from(s, 'utf8'));
}

function derUtcTime(d: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = String(d.getUTCFullYear() % 100).padStart(2, '0');
  const s = `${yy}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  return derTag(0x17, Buffer.from(s, 'ascii'));
}

function derName(cn: string): Buffer {
  return derSeq(derSet(derSeq(derOid([2, 5, 4, 3]), derUtf8(cn))));
}

function wrapPem(label: string, der: Buffer): string {
  const b64 = der.toString('base64');
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

export function generateSelfSignedCert(cn = 'muse-host', validDays = 3650): {
  certPem: string;
  keyPem: string;
  fingerprint256: string;
} {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;

  const serial = randomBytes(16);
  serial[0] &= 0x7f;
  if (serial[0] === 0) serial[0] = 1;

  const now = new Date();
  const notBefore = new Date(now.getTime() - 60_000);
  const notAfter = new Date(now.getTime() + validDays * 86_400_000);

  // sha256WithRSAEncryption OID: 1.2.840.113549.1.1.11
  const sigAlg = derSeq(derOid([1, 2, 840, 113549, 1, 1, 11]), derTag(0x05, Buffer.alloc(0)));
  const name = derName(cn);

  const tbs = derSeq(
    derTag(0xa0, derInt(Buffer.from([2]))), // v3
    derInt(serial),
    sigAlg,
    name, // issuer
    derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
    name, // subject
    spkiDer,
  );

  const signer = createSign('RSA-SHA256');
  signer.update(tbs);
  const sig = signer.sign(privateKey);

  const certDer = derSeq(tbs, sigAlg, derBitString(sig));
  const certPem = wrapPem('CERTIFICATE', certDer);
  const x509 = new X509Certificate(certPem);
  return {
    certPem,
    keyPem,
    fingerprint256: normalizeFingerprint(x509.fingerprint256),
  };
}
