const { calculateAreaPricing, isAreaPriced } = require('../src/data/areaPricing');
const { isStorefrontArticle } = require('../src/data/catalogVisibility');
const { decalArticleNumber } = require('../src/data/customDecalArticles');
const { getNameBadgeCartAdditions, isNameBadge0201 } = require('../src/data/nameBadge0201');
const { outdoorSpec, outdoorArticleNumber } = require('../src/data/outdoorBusinessSigns');
const { getSalesUnit } = require('../src/data/salesUnits');

class CheckoutPricingError extends Error {}

function articleNumber(value) {
  return String(value ?? '').trim().replace(/\s+spec$/i, '');
}

function available(article) {
  return isStorefrontArticle(article) && article.isImplemented !== false && !article.adminArchived;
}

function orderQuantity(value, minimum = 1) {
  const quantity = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  if (!Number.isSafeInteger(quantity) || quantity < minimum || quantity > 100000) {
    throw new CheckoutPricingError('Kontrollera antalet på artiklarna i kundkorgen.');
  }
  return quantity;
}

function catalogPrice(value) {
  const price = typeof value === 'string' && value.trim() ? Number(value) : value;
  if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(Math.round(price * 100))) {
    throw new CheckoutPricingError('En artikel i kundkorgen saknar giltigt pris i artikelregistret.');
  }
  return Math.round(price * 100) / 100;
}

function priceCheckoutCart(cart, catalog) {
  const articles = catalog.articles || [];
  const byId = new Map(articles.map(article => [String(article.id), article]));
  const byNumber = new Map();
  for (const article of articles) {
    const number = articleNumber(article.articleNumber);
    if (number && !byNumber.has(number)) byNumber.set(number, article);
  }

  let totalOre = 0;
  return cart.flatMap(item => {
    const number = articleNumber(item.articleNumber);
    const ids = [item.articleId,item.badgeId].filter(id => id != null && id !== '').map(String);
    const article = ids.length ? byId.get(ids[0]) : byNumber.get(number);
    if (!available(article) || ids.some(id => id !== String(article.id)) || (number && number !== articleNumber(article.articleNumber))) {
      throw new CheckoutPricingError('En artikel i kundkorgen har ändrats eller går inte längre att beställa. Lägg till den på nytt.');
    }
    if (item.hangingStack?.items?.length || item.configuration?.hangingStack?.items?.length) {
      throw new CheckoutPricingError('Skyltpaket beställs via Projekt & Korrektur. Lägg skyltarna separat i kundkorgen.');
    }
    const outdoor = item.dibondSign?.outdoorSign;
    const spec = outdoorSpec(article);
    if (outdoor && spec && (outdoor.withPosts !== spec[1] || outdoorArticleNumber(article,item.dibondSign) !== articleNumber(article.articleNumber))) {
      throw new CheckoutPricingError('Skyltens utförande stämmer inte med artikeln. Välj utförande på nytt.');
    }

    const {extraMagnetProduct,...configuration} = item;
    const line = {
      ...configuration,
      articleId:article.id, badgeId:article.id, articleNumber:decalArticleNumber(article,item),
      badgeName:article.name, categoryId:article.categoryId, productType:article.productType,
      productTypeLabel:article.productTypeLabel || article.subTypeLabel || article.categoryTitle || article.productType,
      previewType:article.previewType || 'image', nameBadgePreset:article.nameBadgePreset,
      salesUnit:getSalesUnit(article), currency:'SEK',
    };

    let price = article.unitPrice ?? article.price;
    if (isAreaPriced(article)) {
      const rate = article.pricePerM2 ?? price;
      catalogPrice(rate);
      const areaPrice = calculateAreaPricing({...article,pricePerM2:rate},item);
      if (!areaPrice) throw new CheckoutPricingError('Kontrollera mått, dekor och kvadratmeterpris för etsfolieringen.');
      Object.assign(line,areaPrice);
      price = areaPrice.unitPrice;
    }

    let quantity = orderQuantity(item.quantity);
    if (article.previewType === 'ot_board') {
      const variant = article.otBoards?.find(board => board.id === item.otBoardId);
      if (!item.otBoard || (item.otBoard.uploadedArtwork ? Boolean(item.otBoardId) : !variant)) {
        throw new CheckoutPricingError('Välj en giltig OT-tavla eller ladda upp ett original på nytt.');
      }
      if (variant) {
        price = variant.unitPrice ?? price;
        Object.assign(line,{otBoardName:variant.name,otBoardLocation:variant.location || '',badgeName:`${article.name} – ${variant.name}`});
      }
    }
    if (article.previewType === 'elevator_board') {
      const variant = article.elevatorBoards?.find(board => board.id === item.elevatorBoardId);
      const mode = item.elevatorOrderMode || 'print';
      if (!item.elevatorBoard || !['complete','print'].includes(mode) || (article.elevatorBoards?.length && !variant) || (item.elevatorBoardId && !variant)) {
        throw new CheckoutPricingError('Välj vilken hisstavla och vilket utförande du vill beställa.');
      }
      if (variant) {
        const option = variant.options?.[mode];
        if (String(option?.articleId) !== String(article.id)) {
          throw new CheckoutPricingError('Hisstavlans utförande stämmer inte med artikeln. Välj tavlan på nytt.');
        }
        const floorCopies = orderQuantity(variant.floorCopies ?? 1,0);
        const cabinCopies = orderQuantity(variant.cabinCopies ?? 0,0);
        quantity = orderQuantity(floorCopies + cabinCopies);
        Object.assign(line,{floorCopies,cabinCopies,elevatorBoardName:variant.name,elevatorBoardLocation:variant.location || '',badgeName:`${article.name} – ${variant.name}`});
      }
    }

    const extraMagnets = orderQuantity(item.extraMagnets ?? 0,0);
    const magnet = extraMagnets ? byNumber.get(String(article.extraMagnetArticleNumber || '02030')) : null;
    if (extraMagnets && (!isNameBadge0201(article) || !article.fields?.extraMagnets || !available(magnet))) {
      throw new CheckoutPricingError('Extra magnetfästen kan inte beställas till den valda artikeln.');
    }
    const magnetArticle = magnet && {...magnet,unitPrice:catalogPrice(magnet.unitPrice ?? magnet.price)};
    const additions = getNameBadgeCartAdditions({ ...line, quantity, unitPrice:catalogPrice(price), extraMagnets },magnetArticle);
    return additions.map(addition => {
      const unitPrice = catalogPrice(addition.unitPrice);
      const lineOre = Math.round(unitPrice * 100) * addition.quantity;
      totalOre += lineOre;
      if (!Number.isSafeInteger(totalOre)) throw new CheckoutPricingError('Beställningens belopp är för stort.');
      return {...addition,unitPrice,lineTotal:lineOre / 100};
    });
  });
}

module.exports = { priceCheckoutCart, CheckoutPricingError };
