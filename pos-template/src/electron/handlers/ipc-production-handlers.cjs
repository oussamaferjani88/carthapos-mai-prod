/** The « Production et recettes » page's channels (production/recipes.cjs; licence module `production`). */
const { sessionAuthor } = require('../security/session.cjs');
const { StockRefusal } = require('../stock/stockRefusal.cjs');
const recipes = require('../production/recipes.cjs');

function registerProductionHandlers(ipcMain, db, hasModule = async () => false) {
  const answer = (channel, work) => ipcMain.handle(channel, async (event, sent) => {
    const author = sessionAuthor(event, channel);
    try {
      return { ok: true, ...(await work(sent, author)) };
    } catch (error) {
      if (error instanceof StockRefusal) return { ok: false, code: error.code, message: error.message, ...(error.details ?? {}) };
      throw error;
    }
  });
  ipcMain.handle('production:list', () => recipes.listProduction(db));
  answer('production:recipe-save', (recipe) => recipes.saveRecipe(db, recipe));
  answer('production:recipe-delete', (id) => recipes.removeRecipe(db, id));
  answer('production:ingredient-save', (ingredient, author) => recipes.saveIngredient(db, author, ingredient));
  answer('production:make', async (asked, author) => recipes.produce(db, author, asked, { batches: await hasModule('serial-batch') }));
  answer('production:cancel', (id, author) => recipes.cancelProduction(db, author, id));
  answer('production:loss', (asked, author) => recipes.recordLoss(db, author, asked));
}

module.exports = { registerProductionHandlers };
