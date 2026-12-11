// JobHack is for tech and product roles only. Judged from the title, since boards have no reliable role field.
const tech =
  /\b(software|developer|engineer(ing)?|sde|swe|programmer|devops|devsecops|sre|site reliability|full[- ]?stack|back[- ]?end|front[- ]?end|mobile|android|ios|web|cloud|platform|infrastructure|data|analytics?|analyst|scientist|machine learning|ml|ai|llm|nlp|deep learning|computer vision|mlops|dba|database|etl|bi|qa|sdet|quality assurance|test automation|security|cyber|architect|embedded|firmware|network|systems?|it|technical program|tpm|product (manager|management|owner|lead|analyst|operations)|engineering manager|ux|ui|product design(er)?)\b/i;

// A title that is plainly an engineering, data or product role. These survive the soft exclusions below.
const core =
  /\b(software|developer|devops|sre|site reliability|full[- ]?stack|back[- ]?end|front[- ]?end|machine learning|data (engineer|scientist|analyst)|ml engineer|product manager|sdet|security engineer)\b/i;

// Never tech, even next to a tech word: "Sales Engineer", "Partner Solutions Architect", "Service Desk Analyst".
const hardNot =
  /\b(sales|account (executive|manager|director|management)|business development|bdr|sdr|customer (success|support|service)|service desk|recruit(er|ing)?|talent|marketing|legal|counsel|commercial|partner|partners|partnerships?|pre-?sales|consultant|consulting|producer|executive assistant|data entry|manufacturing|optical|mechanical|electrical|civil|nurse|clinical|pharma)\b/i;

// Non-tech functions that borrow tech words, like "Financial Analyst". A core title can still carry one ("Software Engineer, Payments Finance").
const softNot =
  /\b(finance|financial|accountant|accounting|payroll|hr|people|operations? (manager|associate)|procurement|supply chain|logistics|content|copywriter|social media|brand|public relations|office|risk|compliance|audit|tax|treasury)\b/i;

export function isTechTitle(title: string) {
  if (!tech.test(title) || hardNot.test(title)) return false;
  return core.test(title) || !softNot.test(title);
}
