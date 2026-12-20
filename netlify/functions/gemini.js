exports.handler = async function (event) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Método no permitido' })
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      statusCode: 503,
      headers,
      body: JSON.stringify({
        error: 'MISSING_API_KEY',
        message: 'La variable de entorno GEMINI_API_KEY no está configurada en Netlify.'
      })
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const prompt = body.prompt || '';
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const systemInstruction =
      body.systemInstruction ||
      'Eres Emi, el simpático asistente veterinario y de cuidado de mascotas de la app MyPets (DailyApps Studio). Responde siempre en español claro, cálido, práctico y estructurado.';

    const contents = [
      ...history.map((turn) => ({
        role: turn.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(turn.text || '') }]
      })),
      {
        role: 'user',
        parts: [{ text: prompt }]
      }
    ];

    const models = ['gemini-3.5-flash-lite', 'gemini-2.5-flash'];
    let lastError = 'Error al conectar con Gemini API';
    let lastStatus = 500;

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048
          }
        })
      });

      const data = await response.json();

      if (response.ok) {
        const reply =
          data?.candidates?.[0]?.content?.parts?.[0]?.text ||
          'No pude generar una respuesta en este momento.';

        return {
          statusCode: 200,
          headers,
          body: JSON.stringify({ reply })
        };
      }

      lastStatus = response.status;
      lastError = data?.error?.message || lastError;

      if (response.status !== 404) {
        break;
      }
    }

    return {
      statusCode: lastStatus,
      headers,
      body: JSON.stringify({
        error: 'GEMINI_API_ERROR',
        message: lastError
      })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: 'SERVER_ERROR',
        message: err.message || 'Error interno del servidor'
      })
    };
  }
};
