// Passkeys (WebAuthn), checked with Web Crypto only.
//
// Registering: the browser gives us the new key's public key (SPKI) and the
// authenticator data. We check the challenge we handed out, the website it was
// made for, and that the key loads.
// Logging in: the authenticator signs (authenticatorData + SHA-256(clientDataJSON))
// with the private key; we check that signature with the saved public key.
// We don't ask for attestation ("none"), like most websites.

export const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s) => {
  const str = String(s || "");
  const b = atob(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest("SHA-256", data));
const equal = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export const ALGS = { ES256: -7, RS256: -257, EdDSA: -8 };

/** the parts of clientDataJSON and authenticatorData every check needs */
async function checkCommon({ clientDataJSON, authenticatorData }, { type, challenge, origin, rpId }) {
  const cdBytes = unb64url(clientDataJSON);
  let cd;
  try {
    cd = JSON.parse(new TextDecoder().decode(cdBytes));
  } catch {
    throw new Error("bad client data");
  }
  if (cd.type !== type) throw new Error("wrong kind of passkey response");
  if (cd.challenge !== challenge) throw new Error("that request expired, try again");
  if (cd.origin !== origin) throw new Error("that passkey response is for another website");
  const auth = unb64url(authenticatorData);
  if (auth.length < 37) throw new Error("bad authenticator data");
  if (!equal(auth.slice(0, 32), await sha256(new TextEncoder().encode(rpId)))) throw new Error("that passkey is for another website");
  const flags = auth[32];
  if (!(flags & 0x01)) throw new Error("the passkey didn't confirm you were there");
  const signCount = new DataView(auth.buffer, auth.byteOffset + 33, 4).getUint32(0);
  return { cdBytes, auth, signCount, userVerified: !!(flags & 0x04) };
}

async function importKey(spki, alg) {
  const der = unb64url(spki);
  if (alg === ALGS.ES256) return crypto.subtle.importKey("spki", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  if (alg === ALGS.RS256) return crypto.subtle.importKey("spki", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (alg === ALGS.EdDSA) return crypto.subtle.importKey("spki", der, { name: "Ed25519" }, false, ["verify"]);
  throw new Error("that kind of passkey isn't supported");
}

/** ECDSA signatures arrive DER-encoded; Web Crypto wants r||s (32 bytes each) */
export function derToRaw(der) {
  if (der[0] !== 0x30) throw new Error("bad signature");
  let i = 2;
  if (der[1] & 0x80) i += der[1] & 0x7f;
  const part = () => {
    if (der[i++] !== 0x02) throw new Error("bad signature");
    const len = der[i++];
    let v = der.slice(i, i + len);
    i += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = part(), s = part();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}

/** a new passkey: returns what to save */
export async function verifyRegistration(res, expected) {
  const { signCount } = await checkCommon(res, { ...expected, type: "webauthn.create" });
  const alg = Number(res.alg);
  if (!Object.values(ALGS).includes(alg)) throw new Error("that kind of passkey isn't supported");
  await importKey(res.publicKey, alg); // throws if it isn't a valid key
  const id = String(res.id || "");
  if (!/^[A-Za-z0-9_-]{16,1400}$/.test(id)) throw new Error("bad passkey id");
  return { id, publicKey: res.publicKey, alg, signCount };
}

/** logging in with a saved passkey: returns the new signature counter */
export async function verifyAssertion(res, expected, saved) {
  const { cdBytes, auth, signCount } = await checkCommon(res, { ...expected, type: "webauthn.get" });
  const data = new Uint8Array(auth.length + 32);
  data.set(auth, 0);
  data.set(await sha256(cdBytes), auth.length);
  const key = await importKey(saved.publicKey, saved.alg);
  let sig = unb64url(res.signature);
  let ok;
  if (saved.alg === ALGS.ES256) ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derToRaw(sig), data);
  else if (saved.alg === ALGS.RS256) ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, data);
  else ok = await crypto.subtle.verify("Ed25519", key, sig, data);
  if (!ok) throw new Error("that passkey didn't check out");
  // a counter that goes backwards can mean a copied key
  if (signCount && saved.signCount && signCount <= saved.signCount) throw new Error("that passkey looks copied, remove it and add it again");
  return signCount;
}
