function parseDelimited(text) {
  text = text.replace(/^\ufeff/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') { quoted = false; closed = true; }
      else cell += char;
      continue;
    }
    if (char === '"' && !cell && !closed) { quoted = true; continue; }
    if (char === delimiter || char === '\n' || char === '\r') {
      row.push(cell);
      cell = '';
      closed = false;
      if (char !== delimiter) {
        if (char === '\r' && text[index + 1] === '\n') index++;
        rows.push(row);
        row = [];
      }
      continue;
    }
    if (closed || char === '"') throw new Error('El CSV contiene comillas fuera de lugar.');
    cell += char;
  }
  if (quoted) throw new Error('El CSV contiene una celda con comillas sin cerrar.');
  row.push(cell);
  if (row.some(value => value !== '')) rows.push(row);
  return rows;
}

const normalized = value => String(value ?? '').trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function validateRoster(input, areas, existing = []) {
  const [labels = [], ...items] = input;
  const columns = labels.map(normalized);
  const emailIndex = columns.findIndex(label => ['correo', 'correo electronico', 'email'].includes(label));
  const areaIndex = columns.indexOf('area');
  const nameIndex = columns.findIndex(label => ['nombre', 'nombre completo', 'nombres y apellidos'].includes(label));
  if (emailIndex < 0 || areaIndex < 0 || new Set(columns.filter(Boolean)).size !== columns.filter(Boolean).length) {
    throw new Error('Incluye encabezados únicos para Correo y Área. Nombre completo es opcional.');
  }
  const nonEmpty = items.map((row, index) => [row, index + 2]).filter(([row]) => row.some(cell => String(cell ?? '').trim()));
  if (!nonEmpty.length || nonEmpty.length > 2000) throw new Error('El archivo debe contener entre 1 y 2000 integrantes.');
  const seen = new Set();
  const current = new Set(existing.map(row => row.email));
  const valid = [];
  const errors = [];
  const ignored = [];
  for (const [row, line] of nonEmpty) {
    const email = String(row[emailIndex] ?? '').trim().toLowerCase();
    const area = areas.find(area => area.active && normalized(area.name) === normalized(row[areaIndex]));
    const name = String(row[nameIndex] ?? '').trim();
    const issues = [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) issues.push('correo inválido');
    if (!area) issues.push('área desconocida o inactiva');
    if (name.length > 160) issues.push('nombre demasiado largo');
    if (email && seen.has(email)) issues.push('correo repetido en el archivo');
    if (email) seen.add(email);
    if (issues.length) errors.push(`Fila ${line} · ${issues.join(', ')}.`);
    else if (current.has(email)) ignored.push(`Fila ${line} · el correo ya figura en el padrón.`);
    else valid.push({ email, area_id: area.id, full_name: name || null });
  }
  return { valid, errors, ignored };
}

export async function readRoster(file, areas, existing) {
  if (!file.size || file.size > 2 * 1024 * 1024) throw new Error('Selecciona un archivo de hasta 2 MB.');
  let rows;
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    rows = await readSheet(file);
  } else if (/\.csv$/i.test(file.name)) {
    rows = parseDelimited(await file.text());
  } else throw new Error('Usa un archivo CSV o XLSX.');
  return validateRoster(rows, areas, existing);
}
