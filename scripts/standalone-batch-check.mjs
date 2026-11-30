import assert from 'node:assert/strict';
import puppeteer from 'puppeteer';
import launcher from '../standalone/server.cjs';

// Drive the real Create Quiz button through the launcher with simulated OpenAI HTTP results.
const first = 'TF|Switches learn source MAC addresses.|T';
const second = 'TF|DNS resolves domain names.|T';
const third = 'TF|UDP does not guarantee delivery.|T';
const fourth = 'TF|An IPv6 address has 128 bits.|T';
const fifth = 'TF|A VLAN is a logical network segment.|T';
const sixth = 'TF|DHCP can assign an IP address.|T';
const seventh = 'TF|An ARP request is normally broadcast.|T';
const incomplete = 'MC|Truncated question|A) Incomplete';
const cases = [
  { name: 'five questions, truncated first response', count: 5, replies: [
    { lines: [first, second, incomplete], finish: 'length' },
    { lines: [first, third, fourth] },
    { lines: [fifth] },
  ], expected: 5 },
  { name: 'ten questions, malformed-only middle batch', count: 10, replies: [
    { lines: [first, second, third] },
    { lines: [incomplete], finish: 'length' },
    { lines: [fourth, fifth, sixth, seventh] },
    { lines: ['TF|TCP supports acknowledgements.|T', 'TF|Routing decisions use destination addresses.|T', 'TF|A subnet mask identifies network bits.|T'] },
  ], expected: 10 },
  { name: 'ten questions, bounded duplicate recovery', count: 10, replies: [
    { lines: [first, second] }, { lines: [first] }, { lines: [first] }, { lines: [first] },
  ], expected: 2 },
  { name: 'provider rejects selected model without retry or fallback', count: 5, replies: [
    { status: 404 },
  ], expected: 0 },
];
let browser;
let activeCase;
let calls;
const server = launcher.createLocalServer({ fetchImpl: async (url, options) => {
  assert.equal(url, 'https://api.openai.com/v1/chat/completions');
  const request = JSON.parse(options.body);
  assert.equal(request.model, 'gpt-4o');
  assert.equal(request.store, false);
  const reply = activeCase.replies[calls++];
  assert.ok(reply, 'unexpected provider call');
  if (reply.status) return new Response('{}', { status: reply.status });
  return new Response(JSON.stringify({
    choices: [{ finish_reason: reply.finish || 'stop', message: { content: reply.lines.join('\n') } }],
  }));
} });

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await puppeteer.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  for (const input of cases) {
    activeCase = input;
    calls = 0;
    const context = await browser.createBrowserContext();
    try {
      const page = await context.newPage();
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem('ezq.landingIntro.visibility', 'never');
        localStorage.setItem('ezq.ai.config', JSON.stringify({ provider: 'openai', model: 'gpt-4o' }));
        localStorage.setItem('ezq.ai.key', 'fake-openai-key-for-test');
      });
      await page.goto(origin);
      await page.waitForFunction(() => window.EZQ?.standalone);
      await page.type('#topicInput', 'Networking');
      await page.select('#countInput', String(input.count));
      await page.click('#generateBtn');
      if (input.expected) {
        await page.waitForFunction(() => document.querySelector('#startToolbarBtn')?.getAttribute('aria-disabled') === 'false');
      } else {
        await page.waitForFunction(() => document.body.textContent.includes('This model is unavailable for your key.'));
      }
      const completed = await page.evaluate(() => window.EZQ.quiz?.questions?.length || 0);
      assert.equal(completed, input.expected, input.name);
      assert.equal(calls, input.replies.length, input.name);
      if (input.expected && input.expected < input.count) {
        assert.ok((await page.evaluate(() => document.body.textContent)).includes(input.expected + ' of ' + input.count));
      }
      process.stdout.write(input.name + ': ' + completed + '/' + input.count + ', ' + calls + ' OpenAI calls\n');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
