const dns = require('node:dns').promises;
const https = require('node:https');
const { isIP, BlockList } = require('node:net');

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blocked.addSubnet(network, prefix, 'ipv4');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [network, prefix] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

function isPrivateIP(address) {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) return !globalV6.check(address, 'ipv6') || blocked.check(address, 'ipv6');
  return true;
}

function invalid(message) {
  return Object.assign(new Error(message), { statusCode: 400 });
}

async function resolvePublicTarget(rawUrl) {
  let url;
  try { url = new URL(rawUrl); } catch { throw invalid('Invalid menu URL'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw invalid('Menu URLs must use public HTTPS on port 443 without credentials');
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw invalid('Private hostnames are not supported');
  }
  const records = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some(record => isPrivateIP(record.address))) {
    throw invalid('Private network URLs are not supported');
  }
  return { url, records };
}

function requestPage(target, signal, maxBytes) {
  return new Promise((resolve, reject) => {
    const request = https.get(target.url, {
      signal,
      headers: { 'User-Agent': 'DiningLens/1.0', 'Accept-Encoding': 'identity' },
      // Connect to the addresses already checked; a second DNS resolution could rebind.
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, target.records);
        else callback(null, target.records[0].address, target.records[0].family);
      },
    }, response => {
      const status = response.statusCode ?? 502;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers.location;
        response.destroy();
        if (!location) return reject(invalid('Menu redirect has no destination'));
        try { return resolve({ redirect: new URL(location, target.url).toString() }); }
        catch { return reject(invalid('Invalid menu redirect')); }
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        return reject(Object.assign(new Error('Menu website is unavailable'), { statusCode: 502 }));
      }
      const tooLarge = () => {
        response.destroy();
        reject(Object.assign(new Error('Menu page is too large'), { statusCode: 413 }));
      };
      if (Number(response.headers['content-length']) > maxBytes) return tooLarge();
      const chunks = [];
      let size = 0;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) return tooLarge();
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('error', reject);
  });
}

async function fetchPublicHtml(rawUrl, { maxBytes = 512 * 1024, timeoutMs = 8000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  let nextUrl = rawUrl;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const target = await resolvePublicTarget(nextUrl);
    signal.throwIfAborted();
    const page = await requestPage(target, signal, maxBytes);
    if (!page.redirect) return { url: target.url.toString(), html: page.html };
    nextUrl = page.redirect;
  }
  throw invalid('Too many menu redirects');
}

module.exports = { fetchPublicHtml, resolvePublicTarget, isPrivateIP };
