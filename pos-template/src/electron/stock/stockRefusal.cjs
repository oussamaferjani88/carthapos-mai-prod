/** A refusal of a stock job, shown by its page as is. */
class StockRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

module.exports = { StockRefusal };
