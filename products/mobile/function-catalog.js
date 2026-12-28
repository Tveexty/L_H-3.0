// Keep file-format names stable. Local names are accepted in the editor only.
const groups = {
  Математические: `SUM:СУММ SUMIF:СУММЕСЛИ SUMIFS:СУММЕСЛИМН SUMPRODUCT:СУММПРОИЗВ SUMSQ:СУММКВ SUMX2MY2:СУММРАЗНКВ SUMX2PY2:СУММСУММКВ SUMXMY2:СУММКВРАЗН PRODUCT:ПРОИЗВЕД SUBTOTAL:ПРОМЕЖУТОЧНЫЕ.ИТОГИ ABS SIGN:ЗНАК SQRT:КОРЕНЬ SQRTPI:КОРЕНЬПИ POWER:СТЕПЕНЬ ROUND:ОКРУГЛ ROUNDUP:ОКРУГЛВВЕРХ ROUNDDOWN:ОКРУГЛВНИЗ MROUND:ОКРУГЛТ CEILING:ОКРВВЕРХ FLOOR:ОКРВНИЗ INT:ЦЕЛОЕ TRUNC:ОТБР MOD:ОСТАТ QUOTIENT:ЧАСТНОЕ EVEN:ЧЁТН ODD:НЕЧЁТ FACT:ФАКТР FACTDOUBLE:ДВФАКТР COMBIN:ЧИСЛКОМБ COMBINA:ЧИСЛКОМБА GCD:НОД LCM:НОК PI:ПИ RAND:СЛЧИС RANDBETWEEN:СЛУЧМЕЖДУ EXP LOG LN LOG10 ROMAN:РИМСКОЕ ARABIC:АРАБСКОЕ BASE:ОСНОВАНИЕ DECIMAL:ДЕС`,
  Финансовые: `PMT:ПЛТ PV:ПС FV:БС NPV:ЧПС IRR:ВСД RATE:СТАВКА IPMT:ПРПЛТ PPMT:ОСПЛТ NPER:КПЕР MIRR:МВСД XIRR:ЧИСТВНДОХ XNPV:ЧИСТНЗ EFFECT:ЭФФЕКТ NOMINAL:НОМИНАЛ SLN:АПЛ SYD:АСЧ DB:ФУО DDB:ДДОБ CUMIPMT:ОБЩПЛАТ CUMPRINC:ОБЩДОХОД ISPMT:ПРОЦПЛАТ FVSCHEDULE:БЗРАСПИС RRI:ЭКВ.СТАВКА PDURATION:ПДЛИТ DISC:СКИДКА PRICEDISC:ЦЕНАСКИДКА TBILLEQ:РАВНОКЧЕК TBILLPRICE:ЦЕНАКЧЕК TBILLYIELD:ДОХОДКЧЕК`,
  Статистические: `AVERAGE:СРЗНАЧ AVERAGEIF:СРЗНАЧЕСЛИ AVERAGEIFS:СРЗНАЧЕСЛИМН COUNT:СЧЁТ COUNTA:СЧЁТЗ COUNTBLANK:СЧИТАТЬПУСТОТЫ COUNTIF:СЧЁТЕСЛИ COUNTIFS:СЧЁТЕСЛИМН MIN:МИН MAX:МАКС MAXIFS:МАКСЕСЛИ MINIFS:МИНЕСЛИ MEDIAN:МЕДИАНА MODE:МОДА STDEV:СТАНДОТКЛОН STDEVP:СТАНДОТКЛОНП VAR:ДИСП VARP:ДИСПР PERCENTILE:ПЕРСЕНТИЛЬ RANK:РАНГ CORREL:КОРРЕЛ LARGE:НАИБОЛЬШИЙ SMALL:НАИМЕНЬШИЙ AVERAGEA:СРЗНАЧА MINA:МИНА MAXA:МАКСА AVEDEV:СРОТКЛ DEVSQ:КВАДРОТКЛ GEOMEAN:СРГЕОМ HARMEAN:СРГАРМ TRIMMEAN:УРЕЗСРЕДНЕЕ PEARSON:ПИРСОН SLOPE:НАКЛОН INTERCEPT:ОТРЕЗОК FORECAST:ПРЕДСКАЗ RSQ:КВПИРСОН FISHER:ФИШЕР FISHERINV:ФИШЕРОБР SKEW:СКОС KURT:ЭКСЦЕСС STANDARDIZE:НОРМАЛИЗАЦИЯ PERMUT:ПЕРЕСТ NORMDIST:НОРМРАСП NORMINV:НОРМОБР NORMSINV:НОРМСТОБР GAMMA:ГАММА GAMMALN:ГАММАНЛОГ PHI:ФИ GAUSS:ГАУСС`,
  "Дата и время": `TODAY:СЕГОДНЯ NOW:ТДАТА DATE:ДАТА YEAR:ГОД MONTH:МЕСЯЦ DAY:ДЕНЬ WEEKDAY:ДЕНЬНЕД DATEDIF:РАЗНДАТ NETWORKDAYS:ЧИСТРАБДНИ EOMONTH:КОНМЕСЯЦ TIME:ВРЕМЯ HOUR:ЧАС MINUTE:МИНУТЫ SECOND:СЕКУНДЫ DAYS:ДНИ DAYS360:ДНЕЙ360 YEARFRAC:ДОЛЯГОДА DATEVALUE:ДАТАЗНАЧ TIMEVALUE:ВРЕМЗНАЧ EDATE:ДАТАМЕС WORKDAY:РАБДЕНЬ WEEKNUM:НОМНЕДЕЛИ ISOWEEKNUM:НОМНЕДЕЛИ.ИСО`,
  Текстовые: `CONCAT:СЦЕП CONCATENATE:СЦЕПИТЬ TEXTJOIN:ОБЪЕДИНИТЬ LEFT:ЛЕВСИМВ RIGHT:ПРАВСИМВ MID:ПСТР LEN:ДЛСТР TRIM:СЖПРОБЕЛЫ UPPER:ПРОПИСН LOWER:СТРОЧН PROPER:ПРОПНАЧ SUBSTITUTE:ПОДСТАВИТЬ REPLACE:ЗАМЕНИТЬ FIND:НАЙТИ SEARCH:ПОИСК TEXT:ТЕКСТ VALUE:ЗНАЧЕН CLEAN:ПЕЧСИМВ EXACT:СОВПАД REPT:ПОВТОР CHAR:СИМВОЛ CODE:КОДСИМВ UNICODE:ЮНИКОД UNICHAR:ЮНИСИМВ NUMBERVALUE:ЧИСЛЗНАЧ FIXED:ФИКСИРОВАННЫЙ T:Т`,
  Логические: `IF:ЕСЛИ IFS:ЕСЛИМН SWITCH:ПЕРЕКЛЮЧ IFERROR:ЕСЛИОШИБКА IFNA:ЕСНД TRUE:ИСТИНА FALSE:ЛОЖЬ AND:И OR:ИЛИ NOT:НЕ XOR:ИСКЛИЛИ`,
  "Ссылки и поиск": `VLOOKUP:ВПР HLOOKUP:ГПР XLOOKUP:ПРОСМОТРХ INDEX:ИНДЕКС MATCH:ПОИСКПОЗ OFFSET:СМЕЩ INDIRECT:ДВССЫЛ CHOOSE:ВЫБОР ROW:СТРОКА COLUMN:СТОЛБЕЦ ROWS:ЧСТРОК COLUMNS:ЧИСЛСТОЛБ LOOKUP:ПРОСМОТР`,
  "Проверка значений": `ISNUMBER:ЕЧИСЛО ISTEXT:ЕТЕКСТ ISBLANK:ЕПУСТО ISLOGICAL:ЕЛОГИЧ ISNONTEXT:ЕНЕТЕКСТ ISEVEN:ЕЧЁТН ISODD:ЕНЕЧЁТ ISERROR:ЕОШИБКА ISERR:ЕОШ ISNA:ЕНД NA:НД N:Ч TYPE:ТИП`,
  Тригонометрические: `SIN COS TAN COT ACOS ASIN ATAN ATAN2 ACOT COSH SINH TANH COTH ASINH ACOSH ATANH ACOTH CSC CSCH SEC SECH DEGREES:ГРАДУСЫ RADIANS:РАДИАНЫ`,
  Инженерные: `BIN2DEC:ДВ.В.ДЕС BIN2HEX:ДВ.В.ШЕСТН BIN2OCT:ДВ.В.ВОСЬМ DEC2BIN:ДЕС.В.ДВ DEC2HEX:ДЕС.В.ШЕСТН DEC2OCT:ДЕС.В.ВОСЬМ HEX2BIN:ШЕСТН.В.ДВ HEX2DEC:ШЕСТН.В.ДЕС HEX2OCT:ШЕСТН.В.ВОСЬМ OCT2BIN:ВОСЬМ.В.ДВ OCT2DEC:ВОСЬМ.В.ДЕС OCT2HEX:ВОСЬМ.В.ШЕСТН BITAND:БИТ.И BITOR:БИТ.ИЛИ BITXOR:БИТ.ИСКЛИЛИ BITLSHIFT:БИТ.СДВИГЛ BITRSHIFT:БИТ.СДВИГП DELTA:ДЕЛЬТА GESTEP:ПОРОГ CONVERT:ПРЕОБР ERF:ФОШ ERFC:ДФОШ COMPLEX:КОМПЛЕКСН IMREAL:МНИМ.ВЕЩ IMAGINARY:МНИМ.ЧАСТЬ IMABS:МНИМ.ABS`,
};
export const categories = Object.keys(groups);
export const names = Object.entries(groups).flatMap(([group, list]) =>
  list.split(" ").map((pair) => {
    const [en, ru = en] = pair.split(":");
    return { group, en, ru };
  }),
);
export const aliases = Object.fromEntries(
  names.flatMap(({ ru, en }) => [
    [ru, en],
    [ru.replaceAll("Ё", "Е"), en],
  ]),
);
aliases.ПРОСМОТРX = "XLOOKUP";
