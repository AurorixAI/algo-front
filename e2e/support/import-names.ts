/**
 * The names of the import specs: 30 children whose surnames all differ (so no two rows are alike), the Latin and the Cyrillic writing of each.
 * No first name has the letter «o» (the Latin «o» may be read as «ў»: that is a GUESS, which a bulk button never takes - the specs that want it say so).
 */
export interface Kid { surname: string; surnameLat: string; first: string; firstLat: string; father: string; fatherLat: string }

const SURNAMES: Array<[string, string]> = [
  ["Каримов", "Karimov"], ["Рахимов", "Rahimov"], ["Саидов", "Saidov"], ["Турсунов", "Tursunov"], ["Назаров", "Nazarov"], ["Султанов", "Sultanov"],
  ["Давлетов", "Davletov"], ["Эргашев", "Ergashev"], ["Фазилов", "Fazilov"], ["Гафуров", "Gafurov"], ["Хамидов", "Hamidov"], ["Исмаилов", "Ismailov"],
  ["Кадиров", "Kadirov"], ["Латипов", "Latipov"], ["Мансуров", "Mansurov"], ["Нуриддинов", "Nuriddinov"], ["Одилов", "Odilov"], ["Пулатов", "Pulatov"],
  ["Расулов", "Rasulov"], ["Собиров", "Sobirov"], ["Тахиров", "Tahirov"], ["Умаров", "Umarov"], ["Валиев", "Valiev"], ["Юнусов", "Yunusov"],
  ["Закиров", "Zakirov"], ["Алиев", "Aliev"], ["Бобоев", "Boboev"], ["Шарипов", "Sharipov"], ["Рустамов", "Rustamov"], ["Каюмов", "Kayumov"],
];
const FIRSTS: Array<[string, string]> = [["Азиз", "Aziz"], ["Санжар", "Sanjar"], ["Тимур", "Timur"], ["Рустам", "Rustam"], ["Акбар", "Akbar"], ["Анвар", "Anvar"], ["Шерзат", "Sherzat"], ["Нигмат", "Nigmat"]];
const FATHERS: Array<[string, string]> = [["Рустам", "Rustam"], ["Акбар", "Akbar"], ["Анвар", "Anvar"], ["Тимур", "Timur"]];

export function kids(count: number): Kid[] {
  return Array.from({ length: count }, (_, i) => {
    const [surname, surnameLat] = SURNAMES[i % SURNAMES.length];
    const [first, firstLat] = FIRSTS[i % FIRSTS.length];
    const [father, fatherLat] = FATHERS[i % FATHERS.length];
    return { surname, surnameLat, first, firstLat, father, fatherLat };
  });
}

const MANY_FIRSTS = ["Азиз", "Санжар", "Тимур", "Рустам", "Акбар", "Анвар", "Шерзат", "Нигмат", "Джамил", "Карим", "Латиф", "Насир", "Саид", "Тохир", "Умид", "Вали", "Юсуф", "Зафар", "Илхом", "Бахтиёр", "Бобур", "Фарход", "Дилшод", "Жасур", "Сардор", "Достон", "Мурод", "Хасан", "Ойбек", "Равшан", "Шохрух", "Эльдор", "Баходир", "Холмат"];

/** Up to 1000 children that are alike to nobody: 30 different surnames x 20 different first names (Cyrillic only). */
export function manyKids(count: number): Array<{ surname: string; first: string }> {
  if (count > SURNAMES.length * MANY_FIRSTS.length) throw new Error("too many kids");
  return Array.from({ length: count }, (_, i) => ({ surname: SURNAMES[i % SURNAMES.length][0], first: MANY_FIRSTS[Math.floor(i / SURNAMES.length)] }));
}
