/**
 * Ядро расчета себестоимости v2.2
 */
export class CostCalculator {
  static calculate(data) {
    const {
      ingredients = [], // основное сырье
      auxMaterials = [], // вспом. материалы
      packagingMaterials = [], // упаковка
      otherCostsPerKg = 0,
      yieldPercent = 100
    } = data;

    // Расчет стоимостей по категориям
    const totalRawCost = ingredients.reduce((sum, i) => sum + (Number(i.weight || 0) * Number(i.price || 0)), 0);
    const totalAuxCost = auxMaterials.reduce((sum, i) => sum + (Number(i.weight || 0) * Number(i.price || 0)), 0);
    const totalPkgCost = packagingMaterials.reduce((sum, i) => sum + (Number(i.weight || 0) * Number(i.price || 0)), 0);
    
    const totalWeightRaw = ingredients.reduce((sum, i) => sum + Number(i.weight || 0), 0);
    const finishedProductWeight = totalWeightRaw * (Number(yieldPercent) / 100);
    
    const totalMaterialsCost = totalRawCost + totalAuxCost + totalPkgCost;
    const baseCostPerKg = finishedProductWeight > 0 ? totalMaterialsCost / finishedProductWeight : 0;
    const costPerKg = baseCostPerKg + Number(otherCostsPerKg);
    const totalProjectCost = totalMaterialsCost + (Number(otherCostsPerKg) * finishedProductWeight);

    return {
      totalWeightRaw,
      finishedProductWeight,
      totalRawCost,
      totalAuxCost,
      totalPkgCost,
      totalProjectCost,
      costPerKg: Number(costPerKg.toFixed(2))
    };
  }
}
