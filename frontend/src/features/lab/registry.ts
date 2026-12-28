export const description =
  "Исследуй математику и информатику через интерактивные эксперименты.";
export const tools = [
  {
    id: "functions",
    subject: "matematika",
    title: "Графики функций",
    description:
      "Меняй коэффициенты, двигай параболу и сравнивай графики на одной плоскости.",
  },
  {
    id: "derivative",
    subject: "matematika",
    title: "Производная",
    description:
      "Проследи, как меняется наклон касательной и где функция меняет направление.",
  },
  {
    id: "trigonometry",
    subject: "matematika",
    title: "Тригонометрия",
    description:
      "Вращай точку на единичной окружности и наблюдай за синусом и косинусом.",
  },
  {
    id: "python",
    subject: "informatika",
    title: "Python по шагам",
    description:
      "Запускай код по строкам и следи за переменными, циклами и вызовами функций.",
  },
  {
    id: "number-systems",
    subject: "informatika",
    title: "Системы счисления",
    description: "Переключай биты, меняй основание и разбирай перевод числа по шагам.",
  },
  {
    id: "logic",
    subject: "informatika",
    title: "Логические выражения",
    description:
      "Собирай схемы из логических элементов и проверяй их по таблице истинности.",
  },
] as const;
export type Tool = (typeof tools)[number];
export type Id = Tool["id"];
