/** A refusal the renderer can show as is (French, like the guard's). */
class SaleRefusal extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'SaleRefusal';
    this.code = code;
    this.details = details;
  }
}

module.exports = { SaleRefusal };
