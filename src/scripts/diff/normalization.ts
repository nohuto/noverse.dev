import { literalAt } from './scanner';
import type { Settings } from './types';

const XREF_COMMENT_RE = /\bXREFs of\b|\bCallers:|\bCallees:/;
const ADDRESS_PREFIX_RE =
  /^(qword|dword|word|byte|xmmword|ymmword|zmmword|oword|unk|loc|off|stru|sub|nullsub)_(?:0x)?[0-9A-Fa-f]{6,}$/i;
const AUTO_IDENTIFIER_DECLARATION_RE =
  /^(?!return\b)(?:[_A-Za-z]\w*(?:\s+[_A-Za-z]\w*)*\s+)(?:\*+\s*)?(?:var_\d+|arg_\d+)(?:\s*\[[^\]]+\])?\s*;\s*$/;
const GENERATED_LABEL_RE = /^LABEL_(\d+)$/;
const KEYWORDS_BEFORE_PAREN = new Set([
  'if',
  'for',
  'while',
  'switch',
  'sizeof',
  'return',
  'case',
]);

const isIdentifierStart = (char: string) => /[A-Za-z_]/.test(char);
const isIdentifierPart = (char: string) => /[A-Za-z0-9_]/.test(char);

const NUMBER_RE =
  /0[xX][0-9A-Fa-f]*[uUlL]*|\d*\.\d+(?:[eE][+-]?\d*)?|\d+(?:[eE][+-]?\d+|[uUlL]*)/y;

const canonicalizeIntegerLiteral = (token: string) => {
  const digits = token.match(/^(0[xX][0-9A-Fa-f]+|\d+)[uUlL]{0,3}$/)?.[1];
  return digits ? BigInt(digits).toString() : token;
};

const stripXrefBlocks = (source: string) => {
  let output = '';
  for (let i = 0; i < source.length; i += 1) {
    const literal = literalAt(source, i);
    if (!literal) {
      output += source[i];
      continue;
    }
    const text = source.slice(i, literal.end);
    const isXref =
      literal.kind === 'blockComment' &&
      literal.closed &&
      XREF_COMMENT_RE.test(text);
    if (!isXref) output += text;
    i = literal.end - 1;
  }
  return output;
};

const transformCodeTokens = (source: string, settings: Settings) => {
  let output = '';

  const identifierMap = new Map<string, string>();
  let argCount = 0;
  let varCount = 0;

  const labelMap = new Map<string, string>();
  let labelCount = 0;

  const mapIdentifier = (identifier: string) => {
    if (!settings.normalizeDecompilerIdentifiers) return identifier;
    if (!/^([av])\d+$/.test(identifier)) return identifier;
    if (!identifierMap.has(identifier)) {
      if (identifier.startsWith('a')) {
        argCount += 1;
        identifierMap.set(identifier, `arg_${argCount}`);
      } else {
        varCount += 1;
        identifierMap.set(identifier, `var_${varCount}`);
      }
    }
    return identifierMap.get(identifier) || identifier;
  };

  const mapGeneratedLabel = (identifier: string) => {
    if (!settings.normalizeGeneratedLabels) return identifier;
    const match = identifier.match(GENERATED_LABEL_RE);
    if (!match) return identifier;
    if (!labelMap.has(identifier)) {
      labelCount += 1;
      labelMap.set(identifier, `LABEL_${labelCount}`);
    }
    return labelMap.get(identifier) || identifier;
  };

  for (let i = 0; i < source.length; i += 1) {
    const literal = literalAt(source, i);
    if (literal) {
      output += source.slice(i, literal.end);
      i = literal.end - 1;
      continue;
    }
    const char = source.charAt(i);

    if (isIdentifierStart(char)) {
      let j = i + 1;
      while (j < source.length && isIdentifierPart(source.charAt(j))) {
        j += 1;
      }
      let identifier = source.slice(i, j);

      if (
        settings.normalizeRelocationSymbols &&
        ADDRESS_PREFIX_RE.test(identifier)
      ) {
        const prefix = identifier.slice(0, identifier.indexOf('_'));
        identifier = `${prefix}_ADDR`;
      }

      identifier = mapIdentifier(identifier);
      identifier = mapGeneratedLabel(identifier);

      output += identifier;
      i = j - 1;
      continue;
    }

    if (/\d/.test(char) || (char === '.' && source[i - 1] !== '.')) {
      NUMBER_RE.lastIndex = i;
      const number = NUMBER_RE.exec(source)?.[0];
      if (number) {
        output += settings.normalizeNumericNotation
          ? canonicalizeIntegerLiteral(number)
          : number;
        i += number.length - 1;
        continue;
      }
    }

    output += char;
  }

  return output;
};

const splitTopLevelArgs = (text: string) => {
  const args: string[] = [];
  let start = 0;
  let depth = 0;

  for (let i = 0; i < text.length; i += 1) {
    const literal = literalAt(text, i);
    if (literal) {
      i = literal.end - 1;
      continue;
    }
    const char = text.charAt(i);
    if (/[([{]/.test(char)) depth += 1;
    else if (/[)\]}]/.test(char)) depth = Math.max(0, depth - 1);
    else if (char === ',' && depth === 0) {
      args.push(text.slice(start, i));
      start = i + 1;
    }
  }

  args.push(text.slice(start));
  return args;
};

const isDefaultPrototypeArg = (value: string) =>
  /^(?:0|0x0+[ul]*|0+[ul]+|null|nullptr|\(void\*\)0+)$/i.test(
    value.replace(/\s+/g, ''),
  );

const normalizePrototypeExpansionArgsPass = (
  source: string,
  settings: Settings,
) => {
  if (!settings.normalizePrototypeExpansionArgs) return source;

  let output = '';

  for (let i = 0; i < source.length; i += 1) {
    const literal = literalAt(source, i);
    if (literal) {
      output += source.slice(i, literal.end);
      i = literal.end - 1;
      continue;
    }
    const char = source.charAt(i);

    if (isIdentifierStart(char)) {
      let j = i + 1;
      while (j < source.length && isIdentifierPart(source.charAt(j))) j += 1;
      const identifier = source.slice(i, j);
      output += identifier;

      let k = j;
      while (k < source.length && /\s/.test(source.charAt(k))) {
        output += source[k];
        k += 1;
      }

      if (
        k < source.length &&
        source[k] === '(' &&
        !KEYWORDS_BEFORE_PAREN.has(identifier)
      ) {
        let depth = 1;
        let m = k + 1;
        while (m < source.length && depth > 0) {
          const literal = literalAt(source, m);
          if (literal) {
            m = literal.end;
            continue;
          }
          if (source[m] === '(') depth += 1;
          if (source[m] === ')') depth -= 1;
          m += 1;
        }

        if (depth === 0) {
          const argsText = source.slice(k + 1, m - 1);
          const args = splitTopLevelArgs(argsText);
          if (args.length >= 3) {
            let cutIndex = args.length;
            while (
              cutIndex > 0 &&
              isDefaultPrototypeArg(args[cutIndex - 1] ?? '')
            ) {
              cutIndex -= 1;
            }
            if (cutIndex < args.length && cutIndex > 0) {
              const kept = args
                .slice(0, cutIndex)
                .map((arg) => arg.trim())
                .join(', ');
              output += `(${kept})`;
              i = m - 1;
              continue;
            }
          }
          output += source.slice(k, m);
          i = m - 1;
          continue;
        }
      }

      i = k - 1;
      continue;
    }

    output += char;
  }

  return output;
};

const stripStorageLocationCommentsPass = (
  source: string,
  settings: Settings,
) => {
  if (!settings.stripStorageLocationComments) return source;

  return source
    .split('\n')
    .map((line) => {
      return line
        .replace(
          /\s*\/\/\s*\[(?:rsp|rbp|esp|ebp)[^\]]*\](?:\s*\[(?:rsp|rbp|esp|ebp)[^\]]*\])*(?:\s*BYREF)?\s*$/i,
          '',
        )
        .replace(
          /\s*\/\/\s*(?:[re]?[abcd]x|[re]?(?:si|di|sp|bp|ip)|r\d+[bwd]?|xmm\d+|ymm\d+|zmm\d+)\s*$/i,
          '',
        );
    })
    .join('\n');
};

const stripAutoIdentifierDeclarationsPass = (
  source: string,
  settings: Settings,
) => {
  if (!settings.normalizeDecompilerIdentifiers) return source;

  return source
    .split('\n')
    .filter((line) => !AUTO_IDENTIFIER_DECLARATION_RE.test(line.trim()))
    .join('\n');
};

const trimTrailingWhitespacePass = (source: string, settings: Settings) => {
  if (!settings.trimTrailingWhitespace) return source;
  return source.replace(/[ \t]+$/gm, '');
};

const finalizeText = (source: string) => {
  const compact = source.replace(/\n{3,}/g, '\n\n').trimEnd();
  return compact ? `${compact}\n` : '';
};

export const normalize = (source: string, settings: Settings) => {
  let text = source;
  if (settings.stripCrossReferenceMetadata) text = stripXrefBlocks(text);
  text = transformCodeTokens(text, settings);
  text = normalizePrototypeExpansionArgsPass(text, settings);
  text = stripStorageLocationCommentsPass(text, settings);
  text = stripAutoIdentifierDeclarationsPass(text, settings);
  text = trimTrailingWhitespacePass(text, settings);
  return finalizeText(text);
};

const VARIABLE_RE = /(?<!\w\+)\bvar_\d+\b/g;

export const matchVariableNames = (left: string, right: string) => {
  const diff = (from: string, to: string, maxEditLength = 1000) =>
    window.Diff.diffLines(from, to, { maxEditLength });

  const parts = diff(
    left.replace(VARIABLE_RE, '\0'),
    right.replace(VARIABLE_RE, '\0'),
  );
  if (!parts) return right;

  const leftLines = left.split('\n');
  const rightLines = right.split('\n');
  const pairs = new Map<string, number>();
  let leftIndex = 0;
  let rightIndex = 0;
  for (const { count, added, removed } of parts) {
    if (!added && !removed)
      for (let i = 0; i < count; i += 1) {
        const to = leftLines[leftIndex + i]!.match(VARIABLE_RE);
        rightLines[rightIndex + i]!.match(VARIABLE_RE)?.forEach((from, at) => {
          const pair = `${from} ${to![at]}`;
          pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
        });
      }
    if (!added) leftIndex += count;
    if (!removed) rightIndex += count;
  }

  const names = new Map<string, string>();
  const taken = new Set<string>();
  for (const [pair] of [...pairs].sort((a, b) => b[1] - a[1])) {
    const [from, to] = pair.split(' ') as [string, string];
    if (names.has(from) || taken.has(to)) continue;
    names.set(from, to);
    taken.add(to);
  }

  let last = 0;
  for (const [name] of left.matchAll(VARIABLE_RE))
    last = Math.max(last, Number(name.slice(4)));
  const renamed = right.replace(VARIABLE_RE, (name) => {
    if (!names.has(name)) names.set(name, `var_${(last += 1)}`);
    return names.get(name)!;
  });

  const edits = diff(left, renamed)?.reduce(
    (sum, { count, added, removed }) => (added || removed ? sum + count : sum),
    0,
  );
  return edits === undefined || diff(left, right, edits) ? right : renamed;
};
