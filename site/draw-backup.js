(function (scope) {
  'use strict';
  const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const amount = text => Number(text.replaceAll(',',''));

  function validateDrawBackup(rule,value) {
    if (!record(rule?.fields) || !record(value) || !record(value.fields) ||
        Object.keys(value).length !== 2 || !Object.hasOwn(value,'goal') || !Object.hasOwn(value,'fields') ||
        !['character','motive','both'].includes(value.goal)) return false;
    const fields = value.fields;
    if (Object.keys(fields).length !== Object.keys(rule.fields).length) return false;
    let pool = 0, configured = false;
    for (const [name, allowed] of Object.entries(rule.fields)) {
      if (!Object.hasOwn(fields,name)) return false;
      const field = fields[name];
      if (allowed === true) {
        if (typeof field !== 'boolean') return false;
        if (name.startsWith('pool-')) {
          configured = true;
          if (field) pool++;
        }
      } else if (Array.isArray(allowed)) {
        if (!allowed.includes(field)) return false;
      } else if (typeof field !== 'string' || field.length > 32 ||
        !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(field.trim()) || amount(field) > allowed) return false;
    }
    if (configured && pool !== rule.poolSize) return false;
    if ('current' in fields && Number(fields.current) >= Number(fields.target)) return false;
    if ('full' in fields && amount(fields.full) + amount(fields.unowned) > rule.fields.full) return false;
    if ('arcSince' in fields && amount(fields.arcSince) > amount(fields['motive-count'])) return false;
    if ('paidEquivalent' in fields && fields.convert &&
      (amount(fields.paid) > 0) !== (amount(fields.paidEquivalent) > 0)) return false;
    return true;
  }
  if (typeof module === 'object' && module.exports) module.exports = { validateDrawBackup };
  else scope.validateDrawBackup = validateDrawBackup;
})(globalThis);
