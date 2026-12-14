function logServerError(context, error) {
  const identifier = value => typeof value === 'string' && /^[a-z][a-z0-9_]{0,47}$/i.test(value);
  const kind = identifier(error?.code) ? error.code : identifier(error?.name) ? error.name : 'Error';
  const status = error?.statusCode ?? error?.status;
  const details = Number.isInteger(status) && status >= 100 && status <= 599 ? `${kind} (${status})` : kind;
  // Error text, stack traces and nested SDK responses can contain personal data.
  console.error(context,details);
}

module.exports = {logServerError};
