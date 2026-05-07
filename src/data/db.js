import Dexie from 'dexie';

export const db = new Dexie('MeatCalcDB');

// Обновляем версию БД для хранения полных данных расчета
db.version(3).stores({
  nomenclature: '++id, name, price, category, unit',
  history: '++id, product_name, date, data' // 'data' будет хранить весь объект расчета
});

db.on('ready', async () => {
  const count = await db.nomenclature.count();
  if (count === 0) {
    await db.nomenclature.bulkAdd([
      { name: 'Говядина в/с', price: 650, category: 'raw', unit: 'кг' },
      { name: 'Свинина нежирная', price: 420, category: 'raw', unit: 'кг' },
      { name: 'Соль нитритная', price: 80, category: 'aux', unit: 'кг' },
      { name: 'Специи ГОСТ', price: 1200, category: 'aux', unit: 'кг' },
      { name: 'Оболочка 45мм', price: 15, category: 'pkg', unit: 'м' },
      { name: 'Вакуум пакет', price: 5, category: 'pkg', unit: 'шт' }
    ]);
  }
});
