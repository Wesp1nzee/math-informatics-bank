export const examples = [
  [
    "Сумма чисел",
    `n = int(input())
s = 0
for i in range(1, n + 1):
    s += i
print(s)`,
    "5",
  ],
  [
    "Секунды в часы и минуты",
    `t = int(input())
print(t // 3600, t % 3600 // 60)`,
    "7320",
  ],
  [
    "Максимум",
    `a = [-6, -2, -8]
best = a[0]
for x in a:
    if x > best:
        best = x
print(best)`,
  ],
  [
    "Чётность",
    `x = int(input())
if x % 2 == 0:
    print("чётное")
else:
    print("нечётное")`,
    "17",
  ],
  [
    "Подсчёт гласных",
    `n = 0
for c in input().lower():
    if c in "аеёиоуыэюя":
        n += 1
print(n)`,
    "Математика",
  ],
  [
    "Переворот строки",
    `s = input()
print(s[::-1])`,
    "алгоритм",
  ],
  [
    "Палиндром",
    `s = input().lower()
print(s == s[::-1])`,
    "Шалаш",
  ],
  [
    "Квадраты в списке",
    `a = []
for i in range(4):
    a.append(i ** 2)
print(a[1:])`,
  ],
  [
    "Делители",
    `n = 18
for i in range(1, n + 1):
    if n % i == 0:
        print(i)`,
  ],
  [
    "Факториал",
    `n = 5
p = 1
while n > 1:
    p *= n
    n -= 1
print(p)`,
  ],
  [
    "Числа Фибоначчи",
    `a = 0
b = 1
for i in range(7):
    print(a)
    a, b = b, a + b`,
  ],
  [
    "Рекурсивная сумма",
    `def total(n):
    if n == 0:
        return 0
    return n + total(n - 1)

print(total(4))`,
  ],
  [
    "Вложенные циклы",
    `for i in range(1, 4):
    for j in range(i):
        print(i, j)`,
  ],
  [
    "Пересечение множеств",
    `a = {1, 2, 4}
b = {2, 3, 4}
print(len(a & b))`,
  ],
  [
    "Частоты в словаре",
    `freq = {}
for c in "банан":
    freq[c] = freq.get(c, 0) + 1
print(freq["а"])`,
  ],
  [
    "Условие цикла",
    `x = 1
while x < 20 and x % 5 != 0:
    x = x * 2 + 1
print(x)`,
  ],
];
export function example(i: number) {
  const [, code, stdin = ""] = examples[i];
  return { code, stdin };
}
