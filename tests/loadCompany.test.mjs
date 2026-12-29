import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CompanyLoadError, loadCompany } from '../src/data/loadCompany.js';
import { makeCompany } from './fixtures/makeCompany.mjs';

const reply = (body, status = 200) => async () => new Response(body, { status });

test('以 base 路徑組出 company.json 的網址', async () => {
  let requested;
  const data = await loadCompany('/ballverse-hq/', async (url) => {
    requested = url;
    return new Response(JSON.stringify(makeCompany()));
  });
  assert.equal(requested, '/ballverse-hq/company.json');
  assert.equal(data.departments.length, 5);
});

const failures = {
  網路中斷: [async () => { throw new TypeError('offline'); }, /無法連線/],
  '404': [reply('', 404), /狀態碼 404/],
  'JSON 損壞': [reply('<!doctype html>'), /JSON 格式有誤/],
  資料違反契約: [reply('{}'), /沒有通過檢查/],
};

for (const [name, [fetchImpl, message]] of Object.entries(failures)) {
  test(`載入失敗：${name}`, async () => {
    await assert.rejects(loadCompany('/', fetchImpl), (error) => {
      assert.ok(error instanceof CompanyLoadError);
      assert.match(error.message, message);
      return true;
    });
  });
}
