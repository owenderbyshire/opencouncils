/**
 * Some council sites leave out the certificate that links theirs to a public authority. Browsers fetch it from the
 * address the site's own certificate gives; Node does not, and refuses the site. This finds the missing certificates so
 * that they can be kept in data/curated/certificates.pem, which the pipeline loads with NODE_EXTRA_CA_CERTS. Every
 * certificate must lead to an authority Node already trusts, so a site is checked as strictly as before.
 */
import { X509Certificate } from "node:crypto";
import tls from "node:tls";

const ROOTS = tls.rootCertificates.map((pem) => new X509Certificate(pem));

/** The certificate a site shows. Nothing is sent to it. */
function shown(host: string): Promise<X509Certificate> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 20_000 }, () => {
      const cert = socket.getPeerX509Certificate();
      socket.destroy();
      if (cert) resolve(cert);
      else reject(new Error("no certificate"));
    });
    socket.on("error", reject);
    socket.on("timeout", () => socket.destroy(new Error("timed out")));
  });
}

const issued = (cert: X509Certificate, by: X509Certificate) => cert.checkIssued(by) && cert.verify(by.publicKey);

/** The certificates between a site's own and a trusted authority. Throws where the trail doesn't reach one. */
export async function missingCertificates(host: string): Promise<X509Certificate[]> {
  const chain: X509Certificate[] = [];
  let cert = await shown(host);
  if (!cert.checkHost(host)) throw new Error("the certificate is for another site");
  while (chain.length < 4) {
    if (ROOTS.some((r) => issued(cert, r))) return chain;
    const url = cert.infoAccess?.match(/CA Issuers - URI:(\S+)/)?.[1];
    if (!url) throw new Error("the certificate doesn't say where its issuer's is");
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const issuer = new X509Certificate(Buffer.from(await res.arrayBuffer()));
    if (!issuer.ca || !issued(cert, issuer) || Date.parse(issuer.validTo) < Date.now()) throw new Error(`${url} did not issue it`);
    chain.push(issuer);
    cert = issuer;
  }
  throw new Error("no trusted authority found");
}
