const profileSecretProperty = "DEMO_PROFILE_SECRET";
const tokenPattern = /^([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

function signProfile(id: string) {
  const secret = PropertiesService.getScriptProperties().getProperty(profileSecretProperty);
  if (!secret || !/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error("Brak poprawnego klucza DEMO_PROFILE_SECRET.");
  }

  const signature = Utilities.computeHmacSha256Signature(`demo-profile:${id}`, secret);
  return Utilities.base64EncodeWebSafe(signature).replace(/=+$/, "");
}

function profileFromId(id: string, signature: string) {
  const code = id.slice(0, 8);

  return {
    userID: `demo:${id}`,
    code: code.toUpperCase(),
    email: `demo-${code}.gosc@${id}.invalid`,
    token: `${id}.${signature}`,
  };
}

export function createDemoProfile() {
  const id = Utilities.getUuid().toLowerCase();
  return profileFromId(id, signProfile(id));
}

export function readDemoProfile(token: string | null) {
  const match = typeof token === "string" && token.length === 80 && tokenPattern.exec(token);
  if (!match) throw new Error("Brak ważnego tokenu gościa demo.");

  const [, id, signature] = match;
  const expected = signProfile(id);
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  if (difference !== 0) throw new Error("Nieprawidłowy token gościa demo.");

  return profileFromId(id, signature);
}
