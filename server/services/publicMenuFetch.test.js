const dns = require('node:dns').promises;
const https = require('node:https');
const { EventEmitter } = require('node:events');
const { isPrivateIP, resolvePublicTarget, fetchPublicHtml } = require('./publicMenuFetch');

afterEach(() => jest.restoreAllMocks());

it.each(['127.0.0.1', '10.0.0.1', '100.64.0.1', '::', '::1', '::ffff:127.0.0.1', 'fe90::1', 'fd00::1', '2001:db8::1'])(
  'rejects non-public address %s', address => expect(isPrivateIP(address)).toBe(true)
);
it.each(['8.8.8.8', '2606:4700:4700::1111'])('allows public address %s', address => {
  expect(isPrivateIP(address)).toBe(false);
});
it.each(['http://example.com', 'https://localhost/menu', 'https://user:pass@example.com', 'https://example.com:3001'])('rejects unsafe URL %s', async url => {
  await expect(resolvePublicTarget(url)).rejects.toMatchObject({ statusCode: 400 });
});

function mockPage(status, headers = {}, chunks = []) {
  return (_url, _options, callback) => {
    const request = new EventEmitter();
    const response = new EventEmitter();
    response.statusCode = status;
    response.headers = headers;
    response.destroy = jest.fn();
    process.nextTick(() => {
      callback(response);
      for (const chunk of chunks) response.emit('data', Buffer.from(chunk));
      response.emit('end');
    });
    return request;
  };
}

it('blocks a redirect before contacting the private destination', async () => {
  jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
  const get = jest.spyOn(https, 'get').mockImplementation(mockPage(302, { location: 'https://127.0.0.1/menu' }));
  await expect(fetchPublicHtml('https://example.com/menu')).rejects.toMatchObject({ statusCode: 400 });
  expect(get).toHaveBeenCalledTimes(1);
});

it('pins the connection to the validated DNS answer', async () => {
  const lookup = jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
  const get = jest.spyOn(https, 'get').mockImplementation(mockPage(200, {}, ['menu']));
  expect((await fetchPublicHtml('https://example.com')).html).toBe('menu');
  lookup.mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
  const callback = jest.fn();
  get.mock.calls[0][1].lookup('example.com', {}, callback);
  expect(callback).toHaveBeenCalledWith(null, '8.8.8.8', 4);
  expect(lookup).toHaveBeenCalledTimes(1);
});

it('stops streaming responses at the byte limit without trusting Content-Length', async () => {
  jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);
  jest.spyOn(https, 'get').mockImplementation(mockPage(200, {}, ['1234', '5678']));
  await expect(fetchPublicHtml('https://example.com', { maxBytes: 5 })).rejects.toMatchObject({ statusCode: 413 });
});
