import { describe, it, expect } from 'vitest';
import { CostCalculator } from '../src/core/calculator';

describe('CostCalculator V2 (Per-KG Other Costs)', () => {
  it('должен добавлять прочие затраты на 1 кг к базовой себестоимости', () => {
    const data = {
      ingredients: [{ weight: 10, price: 10 }], // 100 BYN всего
      yieldPercent: 100, // выход 10 кг
      otherCostsPerKg: 2 // +2 BYN на каждый кг
    };
    const result = CostCalculator.calculate(data);
    expect(result.finishedProductWeight).toBe(10);
    expect(result.costPerKg).toBe(12); // (100/10) + 2
    expect(result.totalProjectCost).toBe(120);
  });

  it('должен корректно считать при уварке и доп. затратах на кг', () => {
    const data = {
      ingredients: [{ weight: 10, price: 40 }], // 400 BYN
      yieldPercent: 80, // выход 8 кг. База: 400/8 = 50 BYN/кг
      otherCostsPerKg: 5 // Итог должен быть 55 BYN/кг
    };
    const result = CostCalculator.calculate(data);
    expect(result.finishedProductWeight).toBe(8);
    expect(result.costPerKg).toBe(55);
  });
});
