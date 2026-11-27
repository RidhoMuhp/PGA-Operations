"use client";

import {
  tapiocaCounterProductTypes,
  tapiocaStaffTaskOptions,
  type TapiocaProductionFormValues,
} from "@/types/tapiocaProduction";

/** Form detail laporan Tapioka, dipisah agar input produksi tetap mudah dirawat. */
export default function TapiocaProductionFields({
  value,
  onChange,
}: {
  value: TapiocaProductionFormValues;
  onChange: (value: TapiocaProductionFormValues) => void;
}) {
  const updateName = (
    field: "operatorNames" | "technicianNames",
    index: number,
    name: string,
  ) => {
    onChange({
      ...value,
      [field]: value[field].map((current, rowIndex) =>
        rowIndex === index ? name : current,
      ),
    });
  };

  const addName = (field: "operatorNames" | "technicianNames") => {
    onChange({ ...value, [field]: [...value[field], ""] });
  };

  const removeName = (
    field: "operatorNames" | "technicianNames",
    index: number,
  ) => {
    onChange({
      ...value,
      [field]: value[field].filter((_, rowIndex) => rowIndex !== index),
    });
  };

  const updateCounter = (
    index: number,
    field: "productType" | "machineNumber" | "counter",
    nextValue: string,
  ) => {
    if (field === "productType") {
      const productType = tapiocaCounterProductTypes.find(
        (allowedType) => allowedType === nextValue,
      );
      if (!productType) return;
      onChange({
        ...value,
        machineCounters: value.machineCounters.map((row, rowIndex) =>
          rowIndex === index ? { ...row, productType } : row,
        ),
      });
      return;
    }

    onChange({
      ...value,
      machineCounters: value.machineCounters.map((row, rowIndex) =>
        rowIndex === index
          ? { ...row, [field]: nextValue }
          : row,
      ),
    });
  };

  const updateStaff = (
    index: number,
    field: "name" | "task" | "machineNumber" | "sewingMachineNumber" | "color",
    nextValue: string,
  ) => {
    onChange({
      ...value,
      staffAssignments: value.staffAssignments.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        if (field === "task") {
          const task = tapiocaStaffTaskOptions.find(
            (option) => option.value === nextValue,
          )?.value;
          if (!task) return row;
          return {
            ...row,
            task,
            machineNumber: task === "tumpah" ? row.machineNumber : "",
            sewingMachineNumber: task === "packing" ? row.sewingMachineNumber : "",
            color: task === "packing" ? row.color : "",
          };
        }
        return { ...row, [field]: nextValue };
      }),
    });
  };

  const updateWaste = (
    index: number,
    field: keyof Omit<TapiocaProductionFormValues["wasteRecords"][number], "machineNumber"> | "machineNumber",
    nextValue: string,
  ) => {
    onChange({
      ...value,
      wasteRecords: value.wasteRecords.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: nextValue } : row,
      ),
    });
  };

  const updateWasteTotal = (
    field: keyof TapiocaProductionFormValues["wasteTotals"],
    nextValue: string,
  ) => {
    onChange({
      ...value,
      wasteTotals: { ...value.wasteTotals, [field]: nextValue },
    });
  };

  const updateProduct = (index: number, sacks: string) => {
    onChange({
      ...value,
      products: value.products.map((row, rowIndex) =>
        rowIndex === index ? { ...row, sacks } : row,
      ),
    });
  };

  const updateMaterial = (
    index: number,
    field: "kilograms" | "sacks",
    nextValue: string,
  ) => {
    onChange({
      ...value,
      rawMaterials: value.rawMaterials.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: nextValue } : row,
      ),
    });
  };

  const renderNames = (
    field: "operatorNames" | "technicianNames",
    label: string,
  ) => (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-800">{label}</h4>
        <button
          type="button"
          disabled={value[field].length >= 100}
          onClick={() => addName(field)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
        >
          Tambah nama
        </button>
      </div>
      <div className="mt-3 space-y-2">
        {value[field].map((name, index) => (
          <div key={index} className="flex gap-2">
            <label className="flex-1 text-xs font-semibold text-slate-600">
              {label} {index + 1}
              <input
                type="text"
                maxLength={120}
                value={name}
                onChange={(event) => updateName(field, index, event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <button
              type="button"
              onClick={() => removeName(field, index)}
              className="mt-5 rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              aria-label={`Hapus ${label.toLocaleLowerCase()} ${index + 1}`}
            >
              Hapus
            </button>
          </div>
        ))}
      </div>
    </section>
  );

  return (
    <>
      <section className="border-t border-slate-100 p-5">
        <h3 className="font-bold text-slate-900">Operator, Teknisi, dan Counter Mesin</h3>
        <p className="mt-1 text-xs text-slate-500">
          Tambahkan semua operator dan teknisi. Counter dicatat per varian dan mesin M1–M12.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {renderNames("operatorNames", "Operator mesin")}
          {renderNames("technicianNames", "Teknisi")}
        </div>
        <div className="mt-5 rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-800">Counter mesin per varian</h4>
            <button
              type="button"
              disabled={
                !value.selectedProductTypes.length ||
                value.machineCounters.length >=
                  value.selectedProductTypes.length * 12
              }
              onClick={() => {
                const productType = value.selectedProductTypes[0];
                if (!productType) return;
                onChange({
                  ...value,
                  machineCounters: [
                    ...value.machineCounters,
                    {
                      productType,
                      machineNumber: "",
                      counter: "",
                    },
                  ],
                });
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              Tambah counter
            </button>
          </div>
          <div className="mt-3 space-y-3">
            {value.machineCounters.map((row, index) => (
              <div key={index} className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
                <label className="text-xs font-semibold text-slate-600">
                  Varian
                  <select
                    value={row.productType}
                    onChange={(event) =>
                      updateCounter(
                        index,
                        "productType",
                        event.target.value,
                      )
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                  >
                    {tapiocaCounterProductTypes
                      .filter((productType) =>
                        value.selectedProductTypes.includes(productType),
                      )
                      .map((productType) => (
                        <option key={productType} value={productType}>
                          {productType}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Mesin
                  <select
                    value={row.machineNumber}
                    onChange={(event) =>
                      updateCounter(index, "machineNumber", event.target.value)
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Pilih mesin</option>
                    {Array.from({ length: 12 }, (_, machineIndex) => {
                      const machineNumber = machineIndex + 1;
                      const alreadySelected = value.machineCounters.some(
                        (other, otherIndex) =>
                          otherIndex !== index &&
                          other.productType === row.productType &&
                          other.machineNumber === String(machineNumber),
                      );
                      return (
                        <option
                          key={machineNumber}
                          value={machineNumber}
                          disabled={alreadySelected}
                        >
                          M{machineNumber}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Counter
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={row.counter}
                    onChange={(event) =>
                      updateCounter(index, "counter", event.target.value)
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...value,
                      machineCounters: value.machineCounters.filter(
                        (_, rowIndex) => rowIndex !== index,
                      ),
                    })
                  }
                  className="self-end rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Hapus
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-slate-100 p-5">
        <div>
          <h3 className="font-bold text-slate-900">Staf Produksi dan Pembagian Tugas</h3>
          <p className="mt-1 text-xs text-slate-500">
            Packing membutuhkan kode mesin jahit MJ1–MJ12 dan warna; tumpah menggunakan mesin M1–M12.
          </p>
        </div>
        <div className="mt-4 space-y-3">
          {value.staffAssignments.map((row, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2"
            >
              <label className="text-xs font-semibold text-slate-600">
                Nama staf
                <input
                  type="text"
                  maxLength={120}
                  value={row.name}
                  onChange={(event) => updateStaff(index, "name", event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Tugas
                <select
                  value={row.task}
                  onChange={(event) => updateStaff(index, "task", event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                >
                  {tapiocaStaffTaskOptions.map((task) => (
                    <option key={task.value} value={task.value}>
                      {task.label}
                    </option>
                  ))}
                </select>
              </label>
              {row.task === "packing" && (
                <>
                  <label className="text-xs font-semibold text-slate-600">
                    Mesin jahit
                    <select
                      value={row.sewingMachineNumber}
                      onChange={(event) =>
                        updateStaff(index, "sewingMachineNumber", event.target.value)
                      }
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                    >
                      <option value="">Pilih mesin jahit</option>
                      {Array.from({ length: 12 }, (_, machineIndex) => (
                        <option key={machineIndex + 1} value={machineIndex + 1}>
                          MJ{machineIndex + 1}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    Warna benang
                    <input
                      type="text"
                      maxLength={80}
                      value={row.color}
                      onChange={(event) => updateStaff(index, "color", event.target.value)}
                      placeholder="Contoh: hijau"
                      className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                    />
                  </label>
                </>
              )}
              {row.task === "tumpah" && (
                <label className="text-xs font-semibold text-slate-600">
                  Mesin tumpah
                  <select
                    value={row.machineNumber}
                    onChange={(event) =>
                      updateStaff(index, "machineNumber", event.target.value)
                    }
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                  >
                    <option value="">Pilih mesin</option>
                    {Array.from({ length: 12 }, (_, machineIndex) => (
                      <option key={machineIndex + 1} value={machineIndex + 1}>
                        M{machineIndex + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    staffAssignments: value.staffAssignments.filter(
                      (_, rowIndex) => rowIndex !== index,
                    ),
                  })
                }
                className="justify-self-start rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Hapus staf
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          disabled={value.staffAssignments.length >= 100}
          onClick={() =>
            onChange({
              ...value,
              staffAssignments: [
                ...value.staffAssignments,
                {
                  name: "",
                  task: "packing",
                  machineNumber: "",
                  sewingMachineNumber: "",
                  color: "",
                },
              ],
            })
          }
          className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
        >
          Tambah staf produksi
        </button>
      </section>

      <section className="grid gap-4 border-t border-slate-100 p-5 sm:grid-cols-3">
        <label className="text-sm font-semibold text-slate-700">
          Counter conveyor
          <input
            type="number"
            min="0"
            step="1"
            value={value.conveyorCounter}
            onChange={(event) =>
              onChange({ ...value, conveyorCounter: event.target.value })
            }
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Selisih counter
          <input
            type="number"
            step="1"
            value={value.counterDifference}
            onChange={(event) =>
              onChange({ ...value, counterDifference: event.target.value })
            }
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Timbangan plastik roll 1 kg (kg)
          <input
            type="number"
            min="0"
            step="0.01"
            value={value.plasticRollKilograms}
            onChange={(event) =>
              onChange({ ...value, plasticRollKilograms: event.target.value })
            }
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
      </section>

      <section className="border-t border-slate-100">
        <div className="px-5 py-4">
          <h3 className="font-bold text-slate-900">Catatan Waste per Mesin</h3>
          <p className="mt-1 text-xs text-slate-500">
            Hanya daun bekas dan PE lembar yang dirinci per mesin M1–M12.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-3 py-3">Mesin</th>
                <th className="px-3 py-3">Daun bekas (kg)</th>
                <th className="px-3 py-3">Waste PE (lembar)</th>
                <th className="px-3 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.wasteRecords.map((row, index) => (
                <tr key={index}>
                  <td className="px-3 py-3">
                    <select
                      value={row.machineNumber}
                      onChange={(event) =>
                        updateWaste(index, "machineNumber", event.target.value)
                      }
                      aria-label={`Mesin waste baris ${index + 1}`}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-2"
                    >
                      <option value="">Pilih</option>
                      {Array.from({ length: 12 }, (_, machineIndex) => {
                        const machineNumber = String(machineIndex + 1);
                        const alreadySelected = value.wasteRecords.some(
                          (other, otherIndex) =>
                            otherIndex !== index &&
                            other.machineNumber === machineNumber,
                        );
                        return (
                          <option
                            key={machineNumber}
                            value={machineNumber}
                            disabled={alreadySelected}
                          >
                            M{machineNumber}
                          </option>
                        );
                      })}
                    </select>
                  </td>
                  {(
                    [
                      ["usedLeavesKg", "Daun bekas kg"],
                      ["peSheets", "Waste PE lembar"],
                    ] as const
                  ).map(([field, label]) => (
                    <td key={field} className="px-3 py-3">
                      <input
                        type="number"
                        min="0"
                        step={field.endsWith("Kg") ? "0.01" : "1"}
                        value={row[field]}
                        onChange={(event) =>
                          updateWaste(index, field, event.target.value)
                        }
                        aria-label={`${label} mesin ${row.machineNumber || index + 1}`}
                        className="w-32 rounded-lg border border-slate-300 px-2 py-2"
                      />
                    </td>
                  ))}
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...value,
                          wasteRecords: value.wasteRecords.filter(
                            (_, rowIndex) => rowIndex !== index,
                          ),
                        })
                      }
                      className="rounded-lg px-2 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-3 border-t border-slate-100 p-5 sm:grid-cols-2">
          {(
            [
              ["rejectSheets", "Total reject (lembar)", "1"],
              ["wastePeKg", "Total waste PE (kg)", "0.01"],
              ["wasteCoverRollKg", "Total waste cover roll (kg)", "0.01"],
              ["wasteCardboardRollKg", "Total waste kardus roll (kg)", "0.01"],
            ] as const
          ).map(([field, label, step]) => (
            <label key={field} className="text-sm font-semibold text-slate-700">
              {label}
              <input
                type="number"
                min="0"
                step={step}
                value={value.wasteTotals[field]}
                onChange={(event) =>
                  updateWasteTotal(field, event.target.value)
                }
                className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={value.wasteRecords.length >= 12}
          onClick={() =>
            onChange({
              ...value,
              wasteRecords: [
                ...value.wasteRecords,
                {
                  machineNumber: "",
                  usedLeavesKg: "",
                  peSheets: "",
                },
              ],
            })
          }
          className="m-5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
        >
          Tambah mesin waste
        </button>
      </section>

      <section className="border-t border-slate-100">
        <div className="px-5 py-4">
          <h3 className="font-bold text-slate-900">Hasil Produksi</h3>
          <p className="mt-1 text-xs text-slate-500">
            Catat jumlah produk dalam satuan zak.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3">Varian produk</th>
                <th className="px-5 py-3">Quantity (zak)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.products.map((row, index) => (
                <tr key={row.productType}>
                  <th className="px-5 py-3 text-left font-medium text-slate-700">
                    {row.productType}
                  </th>
                  <td className="px-5 py-3">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={row.sacks}
                      onChange={(event) => updateProduct(index, event.target.value)}
                      aria-label={`${row.productType} quantity zak`}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-t border-slate-100">
        <div className="px-5 py-4">
          <h3 className="font-bold text-slate-900">Bahan Baku Terpakai</h3>
          <p className="mt-1 text-xs text-slate-500">
            Catat bahan Tapioka dan Tereos dalam kg dan karung.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3">Jenis bahan baku</th>
                <th className="px-5 py-3">Quantity (kg)</th>
                <th className="px-5 py-3">Quantity (karung)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.rawMaterials.map((row, index) => (
                <tr key={row.materialType}>
                  <th className="px-5 py-3 text-left font-medium text-slate-700">
                    {row.materialType}
                  </th>
                  <td className="px-5 py-3">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.kilograms}
                      onChange={(event) =>
                        updateMaterial(index, "kilograms", event.target.value)
                      }
                      aria-label={`${row.materialType} quantity kilogram`}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </td>
                  <td className="px-5 py-3">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={row.sacks}
                      onChange={(event) =>
                        updateMaterial(index, "sacks", event.target.value)
                      }
                      aria-label={`${row.materialType} quantity karung`}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
