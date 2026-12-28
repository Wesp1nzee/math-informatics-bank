type Range = [number, number, number];
const pos: Range = [1, 9, 3],
  step: Range = [1, 9, 5],
  coord: Range = [-6, 6, 2];
export const ranges: Record<string, Range[]> = {
  integrals: [pos, [1, 60, 8], [1, 4, 2]],
  equations: [pos, coord, step],
  intervals: [pos, step, [1, 4, 1]],
  parameters: [pos, coord, step],
  geometry: [pos, step, [1, 4, 1]],
  solids: [pos, step, [1, 8, 4], [0, 360, 35]],
  vectors: [coord, [-6, 6, 4], [-6, 6, -3], coord],
  probability: [
    [1, 6, 3],
    [1, 100, 40],
    [1, 99, 7],
  ],
  sequences: [pos, [1, 3, 2], [2, 10, 6], [1, 2, 1]],
  sorting: [
    [3, 12, 8],
    [1, 99, 12],
    [0, 66, 4],
  ],
  paths: [pos, step, step, pos, [1, 9, 1]],
  turtle: [pos, [1, 180, 90], [1, 36, 4]],
  editor: [
    [3, 40, 17],
    [2, 6, 3],
    [0, 20, 3],
  ],
  recursion: [
    [2, 8, 5],
    [0, 8, 5],
  ],
  dynamic: [
    [2, 16, 9],
    [2, 5, 2],
  ],
  subnets: [
    [0, 255, 139],
    [24, 30, 26],
  ],
  encoding: [
    [2, 64, 9],
    [1, 100, 12],
    [0, 63, 4],
  ],
  games: [
    [5, 25, 17],
    [0, 24, 7],
    [1, 5, 3],
  ],
};
export function limits(id: string, v: number[]) {
  const r = ranges[id].map((a) => [...a]);
  if (id === "encoding") r[2][1] = v[0] - 1;
  if (id === "games") r[1][1] = v[0] - 1;
  if (id === "sorting") r[2][1] = (v[0] * (v[0] - 1)) / 2;
  if (id === "editor") r[2][1] = Math.floor(v[0] / v[1]);
  if (id === "recursion") r[1][1] = v[0] - 1;
  return r;
}
export const initialValues = (id: string) => ranges[id].map((a) => a[2]);
export const list = (n: number) => Array.from({ length: n }, (_, i) => i);
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const round = (n: number) => +n.toFixed(3);
export function compute(id: string, v: number[]) {
  const [a, b, c, d, e] = v;
  let seed = id === "probability" ? c : b;
  const random = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function result(
    names: string,
    values: number[],
    hints: string,
    data: number[] = [],
    note = "",
  ) {
    return {
      metrics: names.split("|").map((label, i) => ({
        label,
        value: round(values[i]),
        hint: hints.split("|")[i],
      })),
      data,
      note,
    };
  }
  switch (id) {
    case "integrals": {
      const w = a / b,
        L = sum(list(b).map((i) => (i * w) ** c)) * w;
      return result(
        "Ширина полосы|Высота справа|Левая сумма|Правая сумма|Интеграл",
        [w, a ** c, L, L + w * a ** c, a ** (c + 1) / (c + 1)],
        "b / n|bᵖ|Сложи площади по левым краям|Добавь к левой сумме bᵖ · b/n|bᵖ⁺¹ / (p + 1)",
      );
    }
    case "equations":
      return result(
        "Корень|Значение при x = 0|Нуль прямой|Значение при x = 2|Прирост за три единицы",
        [(c - b) / a, b, -b / a, 2 * a + b, 3 * a],
        "(c − b) / a|Подставь ноль|−b / a|2a + b|3a",
        [],
        "Решение ax + b > c при x > (" + (c - b) + ") / " + a,
      );
    case "intervals":
      return result(
        "Левый корень|Длина среднего интервала|Значение при нуле|Знак слева (±1)|Степень",
        [-a, a + b, a * (-b) ** c, (-1) ** (c + 1), c + 1],
        "−a|b − (−a)|a · (−b)ᵖ|Слева оба основания отрицательны|Сложи степени множителей",
      );
    case "parameters":
      return result(
        "Число корней|Ось симметрии x|Значение при нуле|Дискриминант|Минимум",
        [1 + Math.sign(c - b), a, a * a + b, 4 * (c - b), b],
        "Сравни m и k|x = h|h² + k|4(m − k)|Квадрат неотрицателен",
        [],
        c >= b ? "x = " + a + " ± √" + (c - b) : "Действительных корней нет",
      );
    case "geometry": {
      const x = a * c,
        y = b * c,
        z = Math.hypot(x, y);
      return result(
        "Гипотенуза|Площадь|Периметр|Высота к гипотенузе|Радиус вписанной окружности",
        [z, (x * y) / 2, x + y + z, (x * y) / z, (x + y - z) / 2],
        "Теорема Пифагора|Половина произведения катетов|Сложи стороны|Раздели удвоенную площадь на гипотенузу|Половина разности суммы катетов и гипотенузы",
      );
    }
    case "solids":
      return result(
        "Объём|Площадь поверхности|Диагональ|Сумма рёбер|Диагональ основания",
        [
          a * b * c,
          2 * (a * b + b * c + a * c),
          Math.hypot(a, b, c),
          4 * (a + b + c),
          Math.hypot(a, b),
        ],
        "abc|2(ab + bc + ac)|√(a² + b² + c²)|4(a + b + c)|√(a² + b²)",
      );
    case "vectors":
      return result(
        "Сумма по x|Сумма по y|Длина u|Скалярное произведение|Площадь параллелограмма",
        [a + c, b + d, Math.hypot(a, b), a * c + b * d, Math.abs(a * d - b * c)],
        "uₓ + vₓ|uᵧ + vᵧ|Теорема Пифагора|Сложи попарные произведения|Модуль определителя",
      );
    case "probability": {
      const data = list(b).map(() => 1 + Math.floor(random() * 6)),
        n = data.filter((x) => x <= a).length;
      return result(
        "Вероятность|Ожидаемое число успехов|Успехи|Частота|Неудачи",
        [a / 6, (a * b) / 6, n, n / b, b - n],
        "k / 6|n · k / 6|Сосчитай грани до k включительно|Успехи / n|Вычти успехи из n",
        data,
      );
    }
    case "sequences": {
      const f = (i: number) => (d === 1 ? a + i * b : a * b ** i),
        data = list(c).map(f);
      return result(
        "Последний член|Сумма|Следующий член|Прирост от начала|Сумма без последнего",
        [f(c - 1), sum(data), f(c), f(c - 1) - a, sum(data) - f(c - 1)],
        "Сделай n − 1 переходов|Сложи столбцы|Выполни ещё один переход|Вычти первый член|Исключи последний столбец",
        data,
      );
    }
    case "sorting": {
      const data = list(a).map(() => 1 + Math.floor(random() * 40)),
        start = data.join("  ");
      let count = 0,
        j = 0;
      for (let i = 0; i < a; i++)
        for (let k = 0; k < a - i - 1 && j < c; k++, j++)
          if (data[k] > data[k + 1]) {
            count++;
            [data[k], data[k + 1]] = [data[k + 1], data[k]];
          }
      return result(
        "Первый элемент|Последний элемент|Обмены|Сравнения без обмена|Осталось сравнений",
        [data[0], data[a - 1], count, c - count, (a * (a - 1)) / 2 - c],
        "Проследи первую пару|Максимум движется вправо|Считай инверсии соседей при проходе|Вычти обмены из сравнений|n(n − 1)/2 − сравнения",
        data,
        "Исходный ряд · " + start,
      );
    }
    case "paths": {
      const data = [a + c, b + d, a + e + d, b + e + c],
        min = Math.min(...data);
      return result(
        "Кратчайшее расстояние|Путь ABD|Путь ACD|Путь ABCD|Путь ACBD",
        [min, ...data],
        "Выбери минимум четырёх сумм|AB + BD|AC + CD|AB + BC + CD|AC + BC + BD",
        data,
        ["ABD", "ACD", "ABCD", "ACBD"].filter((_, i) => data[i] === min).join(" или "),
      );
    }
    case "turtle": {
      let x = 0,
        y = 0;
      const data = [0, 0];
      for (const i of list(c)) {
        x += a * Math.cos((i * b * Math.PI) / 180);
        y += a * Math.sin((i * b * Math.PI) / 180);
        data.push(x, y);
      }
      return result(
        "Длина пути|Конечный угол от 0 до 359°|Конечный x|Конечный y|Расстояние до начала",
        [a * c, (b * c) % 360, x, y, Math.hypot(x, y)],
        "a · n|Остаток bn от деления на 360|Сложи горизонтальные проекции|Сложи вертикальные проекции|Теорема Пифагора",
        data,
      );
    }
    case "editor":
      return result(
        "Единицы|Двойки|Итоговая длина|Сумма цифр|Осталось замен",
        [a - b * c, c, a - (b - 1) * c, a - b * c + 2 * c, Math.floor(a / b) - c],
        "n − k · шаги|По одной за замену|Каждая замена сокращает строку на k − 1|Единицы плюс удвоенное число двоек|Раздели оставшиеся единицы на k нацело",
        [],
        "2".repeat(c) + "1".repeat(a - b * c),
      );
    case "recursion": {
      const f = (n: number): number => (n < 2 ? n : f(n - 1) + f(n - 2));
      return result(
        "F(n)|Листья полного дерева|Всего вызовов|Вызовы F(0)|Глубина в рёбрах",
        [f(a), f(a + 1), 2 * f(a + 1) - 1, f(a - 1), a - 1],
        "Сложи два предыдущих значения|F(n+1)|Удвоенное число листьев минус один|F(n−1)|Спускайся до F(1)",
      );
    }
    case "dynamic": {
      const data = [1];
      for (let i = 1; i <= a; i++) data.push(data[i - 1] + (data[i - b] ?? 0));
      return result(
        "Всего путей|С последним шагом 1|С последним шагом k|Следующая ступень|Сумма по ступеням от 0 до n",
        [
          data[a],
          data[a - 1],
          data[a - b] ?? 0,
          data[a] + (data[a + 1 - b] ?? 0),
          sum(data),
        ],
        "Сложи способы прихода|Значение при n−1|Значение при n−k, для отрицательных индексов ноль|Сложи значения при n и n+1−k|Учти единицу на старте",
        data,
      );
    }
    case "subnets": {
      const size = 2 ** (32 - b),
        net = a - (a % size);
      return result(
        "Адресов|Октет маски|Октет сети|Широковещательный октет|Адресов узлов",
        [size, 256 - size, net, net + size - 1, size - 2],
        "2 в степени 32−p|256 минус размер блока|Округли вниз до кратного размеру блока|Начало следующего блока минус один|Исключи два служебных адреса",
        [a, 256 - size, net],
        "192.168.1." + a + "/" + b,
      );
    }
    case "encoding": {
      const bits = Math.ceil(Math.log2(a));
      return result(
        "Бит на символ|Бит в сообщении|Целых байтов для хранения|Свободные коды|Биты дополнения",
        [
          bits,
          bits * b,
          Math.ceil((bits * b) / 8),
          2 ** bits - a,
          (8 - ((bits * b) % 8)) % 8,
        ],
        "Найди минимальную степень двойки|Умножь длину кода на n|Раздели на 8 и округли вверх|Из числа кодов вычти m|Дополни до кратного 8",
        [],
        c.toString(2).padStart(bits, "0"),
      );
    }
    default: {
      const data = [0];
      for (let i = 1; i <= a; i++) data.push(+data.slice(-c).includes(0));
      return result(
        "До цели|Выигрыш (1 или 0)|Выигрышный ход или 0|Период|Проигрышные позиции от 0 до цели включительно",
        [a - b, data[a - b], (a - b) % (c + 1), c + 1, data.filter((x) => !x).length],
        "n − x|Можно ли оставить сопернику кратное k+1?|Остаток расстояния по модулю k+1|k + 1|Включи саму цель",
        data.reverse(),
      );
    }
  }
}

export function challenge(id: string, i: number) {
  const start = initialValues(id),
    target = compute(id, start).metrics[i].value;
  for (const [j, [lo, hi]] of limits(id, start).entries()) {
    for (const value of [lo, hi, lo + 1]) {
      const next = start.map((x, k) => (k === j ? value : x));
      const candidate = limits(id, next).map(([min, max], k) =>
        Math.max(min, Math.min(max, next[k])),
      );
      if (compute(id, candidate).metrics[i].value !== target) return candidate;
    }
  }
  return start;
}
