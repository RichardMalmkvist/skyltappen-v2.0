const RJL_EMAIL_SUFFIX = '@rjl.se';
const RJL_EMAIL_ERROR = 'Ange en giltig e-postadress som slutar på @rjl.se.';

function portalOrderEmail(orderer = {}) {
  const email = orderer?.purchaserEmail || orderer?.ordererEmail;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isRjlEmail(email) {
  return /^(?!\.)(?![^@]*\.\.)[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}(?<!\.)@rjl\.se$/i.test(email);
}

module.exports = { RJL_EMAIL_SUFFIX, RJL_EMAIL_ERROR, portalOrderEmail, isRjlEmail };
