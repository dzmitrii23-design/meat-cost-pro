import { CostCalculator } from './src/core/calculator.js';
import { db } from './src/data/db.js';
import { supabase } from './src/data/supabaseClient.js';

class App {
    constructor() {
        this.initTabs();
        this.initNomenclature();
        this.initCalculator();
        this.initSettings();
        this.initSupabaseSync(); // Новая логика синхронизации
        this.loadHistory();
        this.editingId = null;
        this.collapsedCats = JSON.parse(localStorage.getItem('collapsedCats') || '[]');
    }

    async initSupabaseSync() {
        console.log('Проверка синхронизации с Supabase...');
        try {
            // Проверяем номенклатуру в облаке
            const { data: cloudNom, error } = await supabase.from('nomenclature').select('id').limit(1);
            if (!error && cloudNom.length === 0) {
                const localNom = await db.nomenclature.toArray();
                if (localNom.length > 0) {
                    console.log('Миграция номенклатуры в облако...');
                    // Удаляем локальные ID для автогенерации в Supabase
                    const toUpload = localNom.map(({id, ...rest}) => rest);
                    await supabase.from('nomenclature').insert(toUpload);
                }
            }

            // Проверяем историю в облаке
            const { data: cloudHist, error: errH } = await supabase.from('history').select('id').limit(1);
            if (!errH && cloudHist.length === 0) {
                const localHist = await db.history.toArray();
                if (localHist.length > 0) {
                    console.log('Миграция истории в облако...');
                    const toUpload = localHist.map(({id, ...rest}) => rest);
                    await supabase.from('history').insert(toUpload);
                }
            }
            console.log('Синхронизация завершена успешно');
        } catch (e) {
            console.error('Ошибка синхронизации:', e);
        }
        this.renderNomenclature();
    }

    // --- Управление Настройками ---
    initSettings() {
        const companyInput = document.getElementById('setting-company');
        const savedCompany = localStorage.getItem('companyName') || 'ООО "МЯСОПЕРЕРАБОТКА"';
        companyInput.value = savedCompany;

        document.getElementById('save-settings-btn').addEventListener('click', () => {
            localStorage.setItem('companyName', companyInput.value);
            alert('Настройки сохранены!');
        });
    }

    // --- Управление Табами ---
    initTabs() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('.tab-btn, .tab-content').forEach(el => el.classList.remove('active'));
                btn.classList.add('active');
                document.getElementById(btn.dataset.tab).classList.add('active');
                
                if (btn.dataset.tab === 'calc-tab') this.refreshAllSelects();
            });
        });
    }

    // --- Управление Номенклатурой ---
    initNomenclature() {
        const form = document.getElementById('nom-form');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const newItem = {
                name: document.getElementById('nom-name').value,
                price: Number(document.getElementById('nom-price').value),
                unit: document.getElementById('nom-unit').value,
                category: document.getElementById('nom-category').value
            };
            
            // Сохраняем и в облако, и локально (для кэша)
            const { error } = await supabase.from('nomenclature').insert([newItem]);
            if (error) alert('Ошибка сохранения в облако: ' + error.message);
            
            await db.nomenclature.add(newItem);
            form.reset();
            this.renderNomenclature();
        });
        this.renderNomenclature();
    }

    async renderNomenclature() {
        const list = document.getElementById('nom-list');
        // Пытаемся взять из облака
        const { data: items, error } = await supabase.from('nomenclature').select('*').order('category', { ascending: false }).order('name');
        
        // Если ошибка облака — берем локально
        const displayItems = error ? await db.nomenclature.toArray() : items;
        const catMap = { 
            raw: { label: '🥩 ОСНОВНОЕ СЫРЬЕ', order: 1 }, 
            aux: { label: '🧂 ВСПОМОГАТЕЛЬНЫЕ МАТЕРИАЛЫ', order: 2 }, 
            pkg: { label: '📦 УПАКОВКА', order: 3 } 
        };
        
        // Группировка
        const grouped = displayItems.reduce((acc, item) => {
            if (!acc[item.category]) acc[item.category] = [];
            acc[item.category].push(item);
            return acc;
        }, {});

        // Отрисовка с заголовками групп
        let html = '';
        const sortedCats = Object.keys(catMap).sort((a, b) => catMap[a].order - catMap[b].order);

        sortedCats.forEach(cat => {
            const catItems = grouped[cat] || [];
            if (catItems.length > 0) {
                const isCollapsed = this.collapsedCats.includes(cat);
                // Заголовок группы
                html += `
                    <tr class="category-row-header ${isCollapsed ? 'collapsed' : ''}" onclick="window.app.toggleCategory('${cat}')">
                        <td colspan="5">
                            <span class="collapse-arrow">${isCollapsed ? '▶' : '▼'}</span>
                            <strong>${catMap[cat].label}</strong>
                            <small style="opacity: 0.5; margin-left: 10px;">(${catItems.length})</small>
                        </td>
                    </tr>
                `;
                // Элементы группы
                catItems.sort((a, b) => a.name.localeCompare(b.name)).forEach(item => {
                    html += `
                        <tr class="cat-row-${cat}" style="display: ${isCollapsed ? 'none' : 'table-row'}">
                            <td>${item.name}</td>
                            <td>${item.unit || 'кг'}</td>
                            <td><span class="accent-dim">${item.category}</span></td>
                            <td>${item.price.toFixed(2)} BYN</td>
                            <td><button class="remove-btn" onclick="window.app.deleteNom(${item.id})">×</button></td>
                        </tr>
                    `;
                });
            }
        });

        list.innerHTML = html;
        window.app = this;
    }

    toggleCategory(cat) {
        if (this.collapsedCats.includes(cat)) {
            this.collapsedCats = this.collapsedCats.filter(c => c !== cat);
        } else {
            this.collapsedCats.push(cat);
        }
        localStorage.setItem('collapsedCats', JSON.stringify(this.collapsedCats));
        this.renderNomenclature();
    }

    async deleteNom(id) {
        if (!confirm('Удалить эту позицию из номенклатуры?')) return;
        
        // Удаляем из облака и локально
        await supabase.from('nomenclature').delete().eq('id', id);
        await db.nomenclature.delete(id);
        
        this.renderNomenclature();
    }

    // --- Управление Калькулятором ---
    initCalculator() {
        document.querySelectorAll('.add-row-btn').forEach(btn => {
            btn.addEventListener('click', () => this.addRow(btn.dataset.type));
        });

        document.getElementById('save-btn').addEventListener('click', () => this.saveCalculation());
        document.getElementById('new-calc-btn').addEventListener('click', () => {
            if (confirm('Очистить форму и начать новый расчет?')) this.resetForm();
        });
        document.getElementById('print-btn').addEventListener('click', () => this.preparePrint());

        // Живой расчет
        document.addEventListener('input', (e) => {
            if (e.target.classList.contains('calc-trigger')) this.runCalculation();
        });

        // Добавляем по одной строке для начала
        this.addRow('raw');
    }

    async addRow(type) {
        const container = document.getElementById(`${type}-rows`);
        
        // Берем из облака
        const { data: items, error } = await supabase.from('nomenclature').select('*').eq('category', type).order('name');
        const displayItems = error ? await db.nomenclature.where('category').equals(type).toArray() : items;
        
        const row = document.createElement('div');
        row.className = 'row-item';
        row.dataset.type = type;

        const options = displayItems.map(i => `<option value="${i.id}" data-price="${i.price}">${i.name}</option>`).join('');

        row.innerHTML = `
            <select class="glass-input calc-trigger row-select">
                <option value="">Выберите...</option>
                ${options}
            </select>
            <input type="number" placeholder="Кол-во" class="glass-input calc-trigger row-qty" step="0.001">
            <div class="unit-display">кг</div>
            <input type="number" placeholder="Цена" class="glass-input calc-trigger row-price" step="0.01">
            <button class="remove-btn">×</button>
        `;

        row.querySelector('.row-select').addEventListener('change', (e) => {
            const selected = items.find(i => i.id == e.target.value);
            if (selected) {
                row.querySelector('.row-price').value = selected.price;
                row.querySelector('.unit-display').textContent = selected.unit || 'кг';
                this.runCalculation();
            }
        });

        row.querySelector('.remove-btn').addEventListener('click', () => {
            row.remove();
            this.runCalculation();
        });

        container.appendChild(row);
    }

    async refreshAllSelects() {
        // Обновляем все существующие селекты данными из БД
        const categories = ['raw', 'aux', 'pkg'];
        for (const cat of categories) {
            const { data: items, error } = await supabase.from('nomenclature').select('*').eq('category', cat).order('name');
            const displayItems = error ? await db.nomenclature.where('category').equals(cat).toArray() : items;
            
            const rows = document.querySelectorAll(`.row-item[data-type="${cat}"]`);
            rows.forEach(row => {
                const select = row.querySelector('.row-select');
                const val = select.value;
                select.innerHTML = `<option value="">Выберите...</option>` + 
                    displayItems.map(i => `<option value="${i.id}" data-price="${i.price}">${i.name}</option>`).join('');
                select.value = val;
            });
        }
    }

    async preparePrint() {
        // Подготовка данных для шаблона
        const name = document.getElementById('product-name').value || 'Без названия';
        const date = new Date().toLocaleDateString('ru-RU');
        const company = localStorage.getItem('companyName') || 'ООО "МЯСОПЕРЕРАБОТКА"';
        
        document.getElementById('p-product-name').textContent = name;
        document.getElementById('p-date').textContent = date;
        document.getElementById('p-company-name').textContent = company;
        
        const sectionsContainer = document.getElementById('print-sections');
        sectionsContainer.innerHTML = '';

        const categories = [
            { id: 'raw', title: '1. Основное сырье' },
            { id: 'aux', title: '2. Вспомогательные материалы' },
            { id: 'pkg', title: '3. Упаковка' }
        ];

        for (const cat of categories) {
            const rows = Array.from(document.querySelectorAll(`.row-item[data-type="${cat.id}"]`))
                .filter(row => row.querySelector('.row-select').value !== '');
            
            if (rows.length === 0) continue;

            let sectionHtml = `<div class="print-section-title">${cat.title}</div>`;
            sectionHtml += `
                <table class="print-table">
                    <thead>
                        <tr>
                            <th>Наименование</th>
                            <th style="width: 40px;">Ед.изм</th>
                            <th style="width: 70px;">Кол-во</th>
                            <th style="width: 80px;">Цена (BYN)</th>
                            <th style="width: 90px;">Сумма (BYN)</th>
                        </tr>
                    </thead>
                    <tbody>
            `;

            let sectionTotal = 0;
            rows.forEach(row => {
                const select = row.querySelector('.row-select');
                const name = select.options[select.selectedIndex].text;
                const qty = Number(row.querySelector('.row-qty').value || 0);
                const price = Number(row.querySelector('.row-price').value || 0);
                const unit = row.querySelector('.unit-display').textContent;
                const total = qty * price;
                sectionTotal += total;

                sectionHtml += `
                    <tr>
                        <td>${name}</td>
                        <td style="text-align: center;">${unit}</td>
                        <td style="text-align: right;">${qty.toFixed(3)}</td>
                        <td style="text-align: right;">${price.toFixed(2)}</td>
                        <td style="text-align: right;">${total.toFixed(2)}</td>
                    </tr>
                `;
            });

            sectionHtml += `
                        <tr style="background: #f9f9f9; font-weight: bold;">
                            <td colspan="4">ИТОГО:</td>
                            <td>${sectionTotal.toFixed(2)}</td>
                        </tr>
                    </tbody>
                </table>
            `;
            sectionsContainer.innerHTML += sectionHtml;
        }

        // Общие итоги
        document.getElementById('p-final-cost').textContent = document.getElementById('res-cost-per-kg').textContent;
        document.getElementById('p-yield').textContent = document.getElementById('yield-percent').value;
        document.getElementById('p-other-costs').textContent = document.getElementById('other-cost').value;

        window.print();
    }

    runCalculation() {
        const getRowData = (type) => Array.from(document.querySelectorAll(`.row-item[data-type="${type}"]`))
            .map(row => ({
                weight: row.querySelector('.row-qty').value || 0,
                price: row.querySelector('.row-price').value || 0
            }));

        const data = {
            ingredients: getRowData('raw'),
            auxMaterials: getRowData('aux'),
            packagingMaterials: getRowData('pkg'),
            otherCostsPerKg: document.getElementById('other-cost').value || 0,
            yieldPercent: document.getElementById('yield-percent').value || 100
        };

        const result = CostCalculator.calculate(data);
        const formatVal = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        document.getElementById('res-raw-cost').textContent = `${formatVal(result.totalRawCost)} BYN`;
        document.getElementById('res-aux-cost').textContent = `${formatVal(result.totalAuxCost)} BYN`;
        document.getElementById('res-pkg-cost').textContent = `${formatVal(result.totalPkgCost)} BYN`;
        
        document.getElementById('res-raw-weight').textContent = `${result.totalWeightRaw.toFixed(3)} кг`;
        document.getElementById('res-final-weight').textContent = `${result.finishedProductWeight.toFixed(3)} кг`;
        document.getElementById('res-total-cost').textContent = `${formatVal(result.totalProjectCost)} BYN`;
        document.getElementById('res-cost-per-kg').textContent = `${formatVal(result.costPerKg)} BYN`;
    }

    async saveCalculation() {
        const name = document.getElementById('product-name').value || 'Без названия';
        const isUpdate = this.editingId !== null;
        
        if (!confirm(isUpdate ? `Обновить существующий расчет "${name}"?` : `Сохранить новый расчет для "${name}"?`)) return;
        
        const cost = document.getElementById('res-cost-per-kg').textContent;
        const data = this.getCurrentFormData();
        
        const record = {
            product_name: name,
            cost,
            date: new Date().toLocaleString(),
            data: data
        };

        if (isUpdate) {
            record.id = this.editingId;
            await supabase.from('history').upsert(record);
            await db.history.put(record);
        } else {
            await supabase.from('history').insert([record]);
            await db.history.add(record);
        }

        this.editingId = null; // Сбрасываем после сохранения
        this.loadHistory();
        this.resetForm();
    }

    getCurrentFormData() {
        const getRowData = (type) => Array.from(document.querySelectorAll(`.row-item[data-type="${type}"]`))
            .map(row => ({
                id: row.querySelector('.row-select').value,
                weight: row.querySelector('.row-qty').value || 0,
                price: row.querySelector('.row-price').value || 0,
                unit: row.querySelector('.unit-display').textContent
            }));

        return {
            ingredients: getRowData('raw'),
            auxMaterials: getRowData('aux'),
            packagingMaterials: getRowData('pkg'),
            otherCostsPerKg: document.getElementById('other-cost').value || 0,
            yieldPercent: document.getElementById('yield-percent').value || 100
        };
    }

    resetForm() {
        this.editingId = null; // Сбрасываем ID редактирования
        // Сброс простых полей
        document.getElementById('product-name').value = '';
        document.getElementById('other-cost').value = 0;
        document.getElementById('yield-percent').value = 100;

        // Очистка всех контейнеров строк
        ['raw', 'aux', 'pkg'].forEach(type => {
            document.getElementById(`${type}-rows`).innerHTML = '';
        });

        // Добавляем одну пустую строку в сырье для удобства
        this.addRow('raw');
        
        // Обнуляем результаты в UI
        this.runCalculation();
    }

    async loadHistory() {
        const { data: history, error } = await supabase.from('history').select('*').order('id', { ascending: false }).limit(50);
        
        const displayHistory = error ? await db.history.orderBy('id').reverse().limit(50).toArray() : history;
        const container = document.getElementById('history-list');
        container.innerHTML = displayHistory.map(item => `
            <div class="history-item">
                <div style="display: flex; justify-content: space-between; align-items: start;">
                    <div>
                        <strong>${item.product_name}</strong><br>
                        <small>${item.date}</small>
                    </div>
                    <div style="display: flex; gap: 5px;">
                        <button class="add-row-btn" onclick="window.app.editHistory(${item.id})">✏️</button>
                        <button class="add-row-btn" onclick="window.app.printHistory(${item.id})">🖨️</button>
                        <button class="remove-btn" onclick="window.app.deleteHistory(${item.id})">×</button>
                    </div>
                </div>
                <div style="margin-top: 10px;" class="accent"><strong>${item.cost}</strong></div>
            </div>
        `).join('');
    }

    async editHistory(id) {
        console.log('Загрузка расчета ID:', id);
        const item = await db.history.get(id);
        
        if (!item || !item.data) {
            alert('Этот расчет был сохранен в старой версии и не содержит данных о составе. Его можно только удалить.');
            return;
        }
        
        this.editingId = id; // Запоминаем, что мы редактируем
        
        // Переключаем на вкладку калькулятора
        document.querySelector('[data-tab="calc-tab"]').click();
        
        // Сначала сбрасываем форму полностью
        document.getElementById('product-name').value = item.product_name || '';
        document.getElementById('other-cost').value = item.data.otherCostsPerKg || 0;
        document.getElementById('yield-percent').value = item.data.yieldPercent || 100;

        // Очищаем контейнеры
        ['raw', 'aux', 'pkg'].forEach(type => {
            document.getElementById(`${type}-rows`).innerHTML = '';
        });

        // Заполняем строки
        const populateRows = async (type, rowsData) => {
            if (!rowsData) return;
            const container = document.getElementById(`${type}-rows`);
            
            for (const rowData of rowsData) {
                await this.addRow(type);
                const lastRow = container.lastElementChild;
                if (lastRow) {
                    const select = lastRow.querySelector('.row-select');
                    const qtyInput = lastRow.querySelector('.row-qty');
                    const priceInput = lastRow.querySelector('.row-price');
                    const unitDisp = lastRow.querySelector('.unit-display');

                    if (select) select.value = rowData.id;
                    if (qtyInput) qtyInput.value = rowData.weight;
                    if (priceInput) priceInput.value = rowData.price;
                    if (unitDisp) unitDisp.textContent = rowData.unit || 'кг';
                }
            }
        };

        try {
            await populateRows('raw', item.data.ingredients);
            await populateRows('aux', item.data.auxMaterials);
            await populateRows('pkg', item.data.packagingMaterials);
            this.runCalculation();
            console.log('Расчет успешно загружен');
        } catch (err) {
            console.error('Ошибка при загрузке строк:', err);
        }
    }

    async printHistory(id) {
        await this.editHistory(id);
        setTimeout(() => this.preparePrint(), 500); // Даем время на отрисовку и вызываем спец. метод печати
    }

    async deleteHistory(id) {
        if (!confirm('Удалить этот расчет из архива?')) return;
        await supabase.from('history').delete().eq('id', id);
        await db.history.delete(id);
        this.loadHistory();
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new App();
});
