type MatchQuery = (text: string) => boolean;

/** Compiles a query against the catalog's lowercased searchable text. */
export function compileInspirationQuery(query: string, advancedSearch = false): MatchQuery | null {
  const normalized = query.toLowerCase().trim();
  if (!advancedSearch) {
    const keywords = [...new Set(normalized.split(/\s+/).filter(Boolean))];
    return text => keywords.every(keyword => text.includes(keyword));
  }

  const tokens = normalized.match(/[()+|-]|[^\s()+|-]+/g) ?? [];
  if (!tokens.length) return () => true;
  let index = 0;

  function parseOr(): MatchQuery {
    const alternatives = [parseAnd()];
    while (tokens[index] === "|") {
      index++;
      alternatives.push(parseAnd());
    }
    return alternatives.length === 1 ? alternatives[0] : text => alternatives.some(match => match(text));
  }

  function parseAnd(): MatchQuery {
    const terms = [parseOperand()];
    while (tokens[index] === "+") {
      index++;
      terms.push(parseOperand());
    }
    return terms.length === 1 ? terms[0] : text => terms.every(match => match(text));
  }

  function parseOperand(): MatchQuery {
    let negate = false;
    while (tokens[index] === "-") {
      negate = !negate;
      index++;
    }
    const token = tokens[index++];
    let match: MatchQuery;
    if (token === "(") {
      match = parseOr();
      if (tokens[index++] !== ")") throw new SyntaxError("Missing closing parenthesis");
    } else {
      if (!token || token === ")" || token === "+" || token === "|") throw new SyntaxError("Expected a search term");
      match = text => text.includes(token);
    }
    return negate ? text => !match(text) : match;
  }

  try {
    const match = parseOr();
    return index === tokens.length ? match : null;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return null;
    throw error;
  }
}
