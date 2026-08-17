import React, { useEffect, useMemo, useState } from 'react';
import './App.css';
import { Enstitu, Kilavuz, RulesResponse, University, UniversitiesData } from './types';
import {
  callOllama,
  extractDocumentText,
  fetchAsArrayBuffer,
  fetchHtmlAsText,
} from './utils';

const OLLAMA_MODEL = 'llama3.1:8b';

function capitalizeWords(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/(?:^|\s)\S/g, (match) => match.toLocaleUpperCase('tr-TR'));
}

function App() {
  const [universities, setUniversities] = useState<University[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUni, setSelectedUni] = useState<string>('');
  const [selectedInstitute, setSelectedInstitute] = useState<string>('');
  const [selectedKilavuz, setSelectedKilavuz] = useState<Kilavuz | null>(null);

  const [docText, setDocText] = useState<string>('');
  const [docLoading, setDocLoading] = useState(false);

  const [userFileText, setUserFileText] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');

  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<RulesResponse | null>(null);
  const [rawResponse, setRawResponse] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const [accessToken, setAccessToken] = useState('');
  const [refreshToken, setRefreshToken] = useState('');
  const [journalId, setJournalId] = useState('5cb47c75-af7c-49b9-b38d-e75a96a7f566');
  const [apiLoading, setApiLoading] = useState(false);
  const [updateLoading, setUpdateLoading] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [tokenRefreshedMessage, setTokenRefreshedMessage] = useState<string | null>(null);
  const [createJournalLoading, setCreateJournalLoading] = useState(false);
  const [createJournalMessage, setCreateJournalMessage] = useState<string | null>(null);

  useEffect(() => {
    fetch('/universities.json')
      .then((res) => {
        if (!res.ok) throw new Error('universities.json yüklenemedi');
        return res.json();
      })
      .then((data: UniversitiesData) => {
        const withKilavuz = data.universiteler.filter((u) =>
          u.enstituler.some((e) => e.tez_yazim_kilavuzu.length > 0)
        );
        setUniversities(withKilavuz);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filteredUniversities = useMemo(() => {
    return universities.sort((a, b) => a.ad.localeCompare(b.ad));
  }, [universities]);

  const selectedUniversity = useMemo(
    () => universities.find((u) => u.ad === selectedUni) || null,
    [universities, selectedUni]
  );

  const availableInstitutes = useMemo<Enstitu[]>(() => {
    if (!selectedUniversity) return [];
    return selectedUniversity.enstituler.filter(
      (e) => e.tez_yazim_kilavuzu.length > 0
    );
  }, [selectedUniversity]);

  const selectedEnstitu = useMemo(
    () => availableInstitutes.find((e) => e.ad === selectedInstitute) || null,
    [availableInstitutes, selectedInstitute]
  );

  const availableKilavuzlar = useMemo<Kilavuz[]>(() => {
    return selectedEnstitu?.tez_yazim_kilavuzu || [];
  }, [selectedEnstitu]);

  useEffect(() => {
    setSelectedInstitute('');
    setSelectedKilavuz(null);
    setDocText('');
    setResult(null);
    setRawResponse('');
    setCreateJournalMessage(null);
  }, [selectedUni]);

  useEffect(() => {
    setSelectedKilavuz(null);
    setDocText('');
    setResult(null);
    setRawResponse('');
    setCreateJournalMessage(null);
  }, [selectedInstitute]);

  const handleReadKilavuz = async (kilavuz: Kilavuz) => {
    setDocLoading(true);
    setError(null);
    setDocText('');
    setResult(null);
    setRawResponse('');
    try {
      const lower = kilavuz.url.toLowerCase();
      let text = '';

      if (lower.endsWith('.pdf') || lower.endsWith('.docx') || lower.endsWith('.doc')) {
        const buffer = await fetchAsArrayBuffer(kilavuz.url);
        text = await extractDocumentText(kilavuz.url, buffer);
      } else {
        text = await fetchHtmlAsText(kilavuz.url);
      }

      setSelectedKilavuz(kilavuz);
      setDocText(text);
    } catch (err: any) {
      setError(err.message || 'Kılavuz okunurken hata oluştu');
    } finally {
      setDocLoading(false);
    }
  };

  const handleUserFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      let text = '';
      if (lower.endsWith('.pdf') || lower.endsWith('.docx') || lower.endsWith('.doc')) {
        text = await extractDocumentText(file.name, buffer);
      } else {
        text = await file.text();
      }
      setUserFileText(text);
    } catch (err: any) {
      setError(err.message || 'Dosya okunurken hata oluştu');
    }
  };

  const buildPrompt = (guideText: string, userText: string): string => {
    return `Aşağıdaki tez yazım kılavuzunu analiz et ve kılavuzda belirtilen kurallara göre aşağıdaki JSON şablonunu doldur. Eğer bir bilgi kılavuzda geçmiyorsa, alanın en yaygın standart değerini veya null/unknown yerine makul bir tahmin kullan. Yanıtında SADECE geçerli JSON olmalı, başka açıklama, markdown kod bloğu veya metin olmamalı.

${userText ? 'Kullanıcının kendi tez/doküman metni:\n' + userText + '\n\n' : ''}Tez Yazım Kılavuzu Metni:\n${guideText}`;
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError('Panoya kopyalanamadı');
    }
  };

  const applyRefreshedTokens = (response: Response) => {
    const newAccess = response.headers.get('X-Refreshed-Access-Token');
    const newRefresh = response.headers.get('X-Refreshed-Refresh-Token');
    console.log('[applyRefreshedTokens] headers', { newAccess: newAccess ? 'present' : 'missing', newRefresh: newRefresh ? 'present' : 'missing' });
    if (newAccess) {
      setAccessToken(newAccess);
      if (newRefresh) {
        setRefreshToken(newRefresh);
      }
      setTokenRefreshedMessage('Access token yenilendi.');
      setTimeout(() => setTokenRefreshedMessage(null), 4000);
    }
  };

  const handleFetchJournalRules = async () => {
    if (!accessToken.trim() || !journalId.trim()) {
      setError('Access token ve Journal ID alanları zorunludur.');
      return;
    }
    setApiLoading(true);
    setError(null);
    setTokenRefreshedMessage(null);
    setResult(null);
    setRawResponse('');
    setDocText('');
    try {
      const response = await fetch('/api/journal-rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          journalId: journalId.trim(),
          accessToken: accessToken.trim(),
          refreshToken: refreshToken.trim(),
        }),
      });

      applyRefreshedTokens(response);
      const text = await response.text();
      setRawResponse(text);

      if (!response.ok) {
        throw new Error(`API isteği başarısız: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`);
      }

      let parsed: any = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Yanıt JSON değil, sadece metin olarak işlemeye devam et
      }

      if (parsed && typeof parsed === 'object' && parsed.rules) {
        setResult(parsed as RulesResponse);
      }

      const docTextValue = typeof parsed === 'object' ? JSON.stringify(parsed, null, 2) : text;
      setDocText(docTextValue);
    } catch (err: any) {
      setError(err.message || 'API isteği sırasında hata oluştu');
    } finally {
      setApiLoading(false);
    }
  };

  const handleUpdateJournalRules = async () => {
    if (!accessToken.trim() || !journalId.trim()) {
      setError('Access token ve Journal ID alanları zorunludur.');
      return;
    }

    let rules: any = null;
    if (result && result.rules) {
      rules = result.rules;
    } else if (rawResponse) {
      try {
        const parsed = JSON.parse(rawResponse);
        if (parsed && parsed.rules) {
          rules = parsed.rules;
        }
      } catch {
        // parse edilemedi
      }
    }

    if (!rules) {
      setError('Gönderilecek rules verisi bulunamadı. Önce Ollama ile analiz yapın veya API\'den kuralları çekin.');
      return;
    }

    setUpdateLoading(true);
    setError(null);
    setUpdateMessage(null);
    setTokenRefreshedMessage(null);
    try {
      const response = await fetch('/api/journal-rules-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          journalId: journalId.trim(),
          accessToken: accessToken.trim(),
          refreshToken: refreshToken.trim(),
          rules,
        }),
      });

      applyRefreshedTokens(response);
      const text = await response.text();
      if (!response.ok) {
        throw new Error(`Güncelleme başarısız: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`);
      }
      setUpdateMessage('Kurallar başarıyla API\'ye gönderildi.');
    } catch (err: any) {
      setError(err.message || 'Kurallar API\'ye gönderilirken hata oluştu');
    } finally {
      setUpdateLoading(false);
    }
  };

  const handleCreateJournal = async () => {
    if (!selectedUniversity || !selectedEnstitu) {
      setError('Üniversite ve enstitü seçimi zorunludur.');
      return;
    }
    if (!accessToken.trim()) {
      setError('Access token alanı zorunludur.');
      return;
    }
    setCreateJournalLoading(true);
    setError(null);
    setCreateJournalMessage(null);
    const universityName = capitalizeWords(selectedUniversity.ad);
    const instituteName = capitalizeWords(selectedEnstitu.ad);
    try {
      const response = await fetch('/api/journals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${universityName} - ${instituteName}`,
          publisher: universityName,
          country: 'Türkiye',
          language: 'tr',
          subjects: [],
          accessToken: accessToken.trim(),
          refreshToken: refreshToken.trim(),
        }),
      });

      applyRefreshedTokens(response);
      const text = await response.text();

      if (!response.ok) {
        throw new Error(`Journal oluşturma başarısız: ${response.status} ${response.statusText}\n${text.slice(0, 500)}`);
      }

      let parsed: any = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Yanıt JSON değil, sadece metin olarak işlemeye devam et
      }

      const newId = parsed?.id || parsed?.data?.id;
      if (!newId) {
        throw new Error('API yanıtında id bilgisi bulunamadı.');
      }

      setJournalId(newId);
      setCreateJournalMessage(`Journal oluşturuldu: ${newId}`);
    } catch (err: any) {
      setError(err.message || 'Journal oluşturulurken hata oluştu');
    } finally {
      setCreateJournalLoading(false);
    }
  };

  const handleAnalyze = async () => {
    if (!docText) {
      setError('Önce bir kılavuz seçip okutmalısınız veya API\'den kuralları çekmelisiniz.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    setResult(null);
    setRawResponse('');
    try {
      const systemPrompt = `Sen bir tez yazım kılavuzu analiz asistanısın. Görevin, sana verilen tez yazım kılavuzundan formatlama ve içerik kurallarını çıkarmak ve aşağıdaki kurallara kesinlikle uymaktır.

Kurallar:
- Yanıt SADECE ve SADECE aşağıdaki JSON Schema'ya uygun bir JSON objesi olmalıdır.
- Başında veya sonunda açıklama, markdown (\`\`\`json), ek metin veya yorum OLMAMALIDIR.
- Kılavuzda olmayan bir bilgi için null, "bilinmiyor", "N/A" kullanma; bunun yerine ilgili alanın yaygın akademik standart değerini makul bir şekilde tahmin et.
- sectionOrder bir string dizisi olmalıdır. Türkçe tezlerde tipik sıra: ["Giriş","Materyal ve Yöntem","Bulgular","Tartışma","Sonuç"].
- Boolean değerler sadece true veya false olmalıdır.
- Sayısal değerler number tipinde olmalıdır (örnek: 12, 1.15, 2.5).
- Tarih alanları ISO 8601 formatında string olmalıdır.
- Kılavuzda geçen özel format şartları varsa specialFormat alanına yaz; yoksa boş string bırak.`;

      const rulesSchema = {
        type: 'object',
        properties: {
          rules: {
            type: 'object',
            properties: {
              citationStyle: { type: 'string' },
              fontFamily: { type: 'string' },
              fontSize: { type: 'number' },
              lineSpacing: { type: 'number' },
              marginCm: { type: 'number' },
              justified: { type: 'boolean' },
              twoColumn: { type: 'boolean' },
              columnGapCm: { type: 'number' },
              headingNumbering: { type: 'boolean' },
              pageNumbers: { type: 'boolean' },
              lineNumbers: { type: 'boolean' },
              bilingualAbstract: { type: 'boolean' },
              abstractWordLimit: { type: 'number' },
              keywordMin: { type: 'number' },
              keywordMax: { type: 'number' },
              sectionOrder: { type: 'array', items: { type: 'string' } },
              requiresCoverLetter: { type: 'boolean' },
              requiresHighlights: { type: 'boolean' },
              requiresAuthorConfirmation: { type: 'boolean' },
              requiresGraphicalAbstract: { type: 'boolean' },
              specialFormat: { type: 'string' },
              submissionNotes: { type: 'string' },
              pageSize: { type: 'string' },
              referenceStyle: { type: 'string' },
              _disciplineDefault: { type: 'string' },
              _disciplineDefaultAt: { type: 'string' },
            },
            required: [
              'citationStyle',
              'fontFamily',
              'fontSize',
              'lineSpacing',
              'marginCm',
              'justified',
              'twoColumn',
              'columnGapCm',
              'headingNumbering',
              'pageNumbers',
              'lineNumbers',
              'bilingualAbstract',
              'abstractWordLimit',
              'keywordMin',
              'keywordMax',
              'sectionOrder',
              'requiresCoverLetter',
              'requiresHighlights',
              'requiresAuthorConfirmation',
              'requiresGraphicalAbstract',
              'specialFormat',
              'submissionNotes',
              'pageSize',
              'referenceStyle',
              '_disciplineDefault',
              '_disciplineDefaultAt',
            ],
          },
        },
        required: ['rules'],
      };

      const response = await callOllama({
        model: OLLAMA_MODEL,
        system: systemPrompt,
        prompt: buildPrompt(docText, userFileText),
        stream: false,
        format: rulesSchema,
      });

      setRawResponse(response);
      const cleaned = response.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
      const parsed: RulesResponse = JSON.parse(cleaned);
      setResult(parsed);
    } catch (err: any) {
      setError(err.message || 'Analiz sırasında hata oluştu');
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return <div className="App">Yükleniyor...</div>;
  }

  return (
    <div className="App">
      <header className="App-header">
        <h1>Tez Yazım Kılavuzu Analizi</h1>
      </header>

      <main className="App-main">
        {error && <div className="error">Hata: {error}</div>}
        {tokenRefreshedMessage && <div className="info">{tokenRefreshedMessage}</div>}

        <section className="form-section api-section">
          <h3>AYBIS API Ayarları</h3>
          <label>
            Access Token
            <input
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="Bearer token giriniz"
            />
          </label>
          <label>
            Refresh Token (opsiyonel)
            <input
              type="password"
              value={refreshToken}
              onChange={(e) => setRefreshToken(e.target.value)}
              placeholder="Refresh token giriniz"
            />
          </label>
          <label>
            Journal ID
            <input
              type="text"
              value={journalId}
              onChange={(e) => setJournalId(e.target.value)}
              placeholder="5cb47c75-af7c-49b9-b38d-e75a96a7f566"
            />
          </label>
          <button
            className="analyze-button"
            onClick={handleFetchJournalRules}
            disabled={apiLoading}
          >
            {apiLoading ? 'API\'den Kurallar Çekiliyor...' : 'Kuralları API\'den Çek'}
          </button>
        </section>

        <section className="form-section">
          <label>
            Üniversite
            <select
              value={selectedUni}
              onChange={(e) => setSelectedUni(e.target.value)}
            >
              <option value="">Seçiniz</option>
              {filteredUniversities.map((u) => (
                <option key={u.ad} value={u.ad}>
                  {u.ad} ({u.sehir})
                </option>
              ))}
            </select>
          </label>

          <label>
            Enstitü
            <select
              value={selectedInstitute}
              onChange={(e) => setSelectedInstitute(e.target.value)}
              disabled={!selectedUni}
            >
              <option value="">Seçiniz</option>
              {availableInstitutes.map((e) => (
                <option key={e.ad} value={e.ad}>
                  {e.ad}
                </option>
              ))}
            </select>
          </label>

          {selectedUniversity && selectedEnstitu && (
            <button
              className="analyze-button"
              onClick={handleCreateJournal}
              disabled={createJournalLoading}
            >
              {createJournalLoading ? 'Oluşturuluyor...' : 'Üniversite + Enstitü Ekle'}
            </button>
          )}
          {createJournalMessage && <div className="info">{createJournalMessage}</div>}
        </section>

        {selectedEnstitu && availableKilavuzlar.length > 0 && (
          <section className="kilavuz-section">
            <h3>Tez Yazım Kılavuzları</h3>
            <ul>
              {availableKilavuzlar.map((k) => (
                <li key={k.url}>
                  <button
                    onClick={() => handleReadKilavuz(k)}
                    disabled={docLoading}
                    className={selectedKilavuz?.url === k.url ? 'active' : ''}
                  >
                    {k.baslik}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {docLoading && <div className="info">Kılavuz okunuyor...</div>}

        {selectedKilavuz && docText && (
          <section className="info">
            <strong>Seçili kılavuz:</strong> {selectedKilavuz.baslik}
            <br />
            <small>Çıkarılan karakter sayısı: {docText.length}</small>
          </section>
        )}

        {!selectedKilavuz && docText && rawResponse && (
          <section className="info">
            <strong>Kaynak:</strong> AYBIS API
            <br />
            <small>Çıkarılan karakter sayısı: {docText.length}</small>
          </section>
        )}

        <section className="file-section">
          <label>
            İsteğe Bağlı: Kendi Tez/Dokümanınızı Yükleyin
            <input type="file" accept=".pdf,.docx,.doc,.txt" onChange={handleUserFile} />
          </label>
          {fileName && <small>Yüklenen dosya: {fileName}</small>}
        </section>

        <button
          className="analyze-button"
          onClick={handleAnalyze}
          disabled={!docText || analyzing}
        >
          {analyzing ? 'Ollama Analiz Ediyor...' : 'Ollama ile Analiz Et'}
        </button>

        {result && (
          <section className="result-section">
            <h2>Ollama Yanıtı {copied && <span className="copied-badge">Kopyalandı!</span>}</h2>
            <pre
              className="copyable"
              onClick={() => handleCopy(JSON.stringify(result, null, 2))}
              title="Kopyalamak için tıklayın"
            >
              {JSON.stringify(result, null, 2)}
            </pre>
          </section>
        )}

        {!result && rawResponse && (
          <section className="result-section">
            <h2>Ham Ollama Yanıtı {copied && <span className="copied-badge">Kopyalandı!</span>}</h2>
            <pre
              className="copyable"
              onClick={() => handleCopy(rawResponse)}
              title="Kopyalamak için tıklayın"
            >
              {rawResponse}
            </pre>
          </section>
        )}

        {(result || rawResponse) && (
          <section className="result-section">
            <button
              className="analyze-button"
              onClick={handleUpdateJournalRules}
              disabled={updateLoading}
            >
              {updateLoading ? 'API\'ye Gönderiliyor...' : 'Oluşan Kuralları API\'ye Gönder (PUT)'}
            </button>
            {updateMessage && <div className="info">{updateMessage}</div>}
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
