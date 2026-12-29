import { formatError, validateCompany } from './validateCompany.js';

const TIMEOUT_MS = 15_000;

/** 載入失敗；message 可直接給使用者看，details 為補充說明。 */
export class CompanyLoadError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'CompanyLoadError';
    this.details = details;
  }
}

/** 載入並檢查公司資料；只有通過檢查的資料才會回傳。 */
export async function loadCompany(baseUrl, fetchImpl = fetch) {
  let text;
  try {
    const response = await fetchImpl(`${baseUrl}company.json`, {
      cache: 'no-cache',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new CompanyLoadError(`找不到或無法讀取公司資料（狀態碼 ${response.status}）。`);
    }
    text = await response.text();
  } catch (error) {
    if (error instanceof CompanyLoadError) throw error;
    throw new CompanyLoadError('無法連線取得公司資料，請確認網路後再試一次。');
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new CompanyLoadError('公司資料的 JSON 格式有誤，暫時無法顯示。');
  }

  const errors = validateCompany(data);
  if (errors.length > 0) {
    throw new CompanyLoadError('公司資料沒有通過檢查，暫時無法顯示。', errors.map(formatError));
  }
  return data;
}
