<?php
declare(strict_types=1);

/**
 * The public MCP server at https://wecanwhen.app/mcp (WCW-264): the website's own facts as tools for AI agents.
 * Read only and the same for everyone. It reads files the build writes next to it (md/facts.json, md/index.json,
 * the Markdown pages, version.json) and nothing else: no free text in, nothing stored or logged, no request out.
 *
 * Streamable HTTP, one JSON answer per POST. Two kinds of client:
 *  - 2026-07-28: no handshake, each request names its version and repeats it in the headers;
 *  - 2025-11-25, 2025-06-18, 2025-03-26: "initialize" first. No session is kept, so nothing has to follow it.
 * Every Origin is fine on purpose: there is no sign-in, no cookie and nothing private to protect from another site.
 */
ini_set('display_errors', '0');
ini_set('log_errors', '0');
ini_set('default_mimetype', '');
header_remove('X-Powered-By');
header('Access-Control-Allow-Origin: *');
header('Cache-Control: no-store');

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const META = 'io.modelcontextprotocol/';
const MAX_BODY = 65536;
const MAX_BATCH = 10;

/** An error for the client: JSON-RPC code, plain words, HTTP status. */
final class Refusal extends Exception
{
    public function __construct(int $code, string $message, public readonly int $http = 200, public readonly ?array $data = null)
    {
        parent::__construct($message, $code);
    }
}

function json(mixed $value, int $flags = 0): string
{
    return json_encode($value, $flags | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
}

function send(int $status, ?array $body = null): never
{
    http_response_code($status);
    if ($body !== null) {
        header('Content-Type: application/json');
        echo json($body);
    }
    exit;
}

function failure(Refusal $e, int|string|null $id = null): array
{
    $error = ['code' => $e->getCode(), 'message' => $e->getMessage()] + ($e->data ? ['data' => $e->data] : []);
    return ['jsonrpc' => '2.0'] + ($id === null ? [] : ['id' => $id]) + ['error' => $error];
}

/** A JSON file of the build. */
function built(string $file): array
{
    return json_decode((string) @file_get_contents(__DIR__ . "/$file"), true, 32, JSON_THROW_ON_ERROR);
}

function serverInfo(): array
{
    $version = is_file(__DIR__ . '/version.json') ? built('version.json')['version'] : '0';
    return ['name' => 'wecanwhen', 'title' => 'WeCanWhen', 'version' => $version];
}

/** The tools. Every argument is one of a fixed list, so nothing a client writes reaches a file name. */
function tools(array $facts, array $pages): array
{
    $topics = array_column($facts['help'], 'topicTitle', 'topic');
    $topicList = implode('; ', array_map(fn($id, $title) => "$id: $title", array_keys($topics), $topics));
    $arg = fn(string $description, array $values) => ['type' => 'string', 'enum' => array_values($values), 'description' => $description];
    $tool = fn(string $name, string $title, string $description, array $args = [], array $required = []) => [
        'name' => $name,
        'title' => $title,
        'description' => $description,
        'inputSchema' => ['type' => 'object'] + ($args ? ['properties' => $args] : []) + ($required ? ['required' => $required] : []) + ['additionalProperties' => false],
        'annotations' => ['title' => $title, 'readOnlyHint' => true, 'openWorldHint' => false],
    ];
    return [
        $tool('about_wecanwhen', 'About WeCanWhen', 'What WeCanWhen is, what people use it for, the website languages and the contact address.'),
        $tool('get_prices', 'Prices', 'The free plan, Pro and the founding offers in one currency, with the limits of each plan.',
            ['currency' => $arg($facts['plans']['currencyRule'], array_keys($facts['plans']['prices']))], ['currency']),
        $tool('get_help', 'Help', 'The questions and answers of one topic, in the words of the help in the app. In English, also the names of the buttons; the app shows them in the person\'s own language.',
            ['topic' => $arg($topicList, array_keys($topics))], ['topic']),
        $tool('list_pages', 'List of pages', 'The public pages of the website with address, title, description and language.',
            ['language' => $arg('Only the pages in this language. Without it: all pages.', array_unique(array_column($pages, 'language')))]),
        $tool('read_page', 'Read a page', 'The text of one public page as Markdown.',
            ['path' => $arg('The path of the page, as in list_pages.', array_column($pages, 'path'))], ['path']),
    ];
}

/** What is wrong with the arguments, checked against the tool's own schema; null when they are fine. */
function wrongArgument(array $schema, array $args): ?string
{
    $known = $schema['properties'] ?? [];
    foreach ($schema['required'] ?? [] as $name) {
        if (!array_key_exists($name, $args)) {
            return "Missing argument: $name. One of: " . implode(', ', $known[$name]['enum']);
        }
    }
    if (array_diff_key($args, $known)) {
        return $known ? 'Unknown argument. This tool takes only: ' . implode(', ', array_keys($known)) : 'This tool takes no arguments';
    }
    foreach ($args as $name => $value) {
        if (!in_array($value, $known[$name]['enum'], true)) {
            return "Wrong value for $name. One of: " . implode(', ', $known[$name]['enum']);
        }
    }
    return null;
}

function prices(array $plans, string $currency): array
{
    $price = $plans['prices'][$currency];
    $founding = $plans['founding'];
    $out = [
        'currency' => $currency,
        'currencyRule' => $plans['currencyRule'],
        'free' => ['price' => $price['free']] + $plans['free'],
        'pro' => ['monthly' => $price['proMonthly'], 'yearly' => $price['proYearly']] + $plans['pro'],
    ];
    // The founding offers end on a date; after it they are not part of the answer.
    if (gmdate('Y-m-d') <= $founding['until']) {
        $out['founding'] = [
            'until' => $founding['until'],
            'onlyWhilePlacesAreLeft' => true,
            'proYearly' => ['price' => $price['proYearlyFounding'], 'forFirstGroups' => $founding['yearlyForFirstGroups'], 'priceStays' => $founding['yearlyPriceStays']],
            'proLifetimePaidOnce' => [
                'places' => $founding['lifetimePlaces'],
                'price' => $price['lifetimeFounding'],
                'priceForFirstPlaces' => $price['lifetimeFoundingFirst'],
                'firstPlaces' => $founding['lifetimeFirstPlaces'],
            ],
        ];
    }
    return $out;
}

function callTool(stdClass $params, string $version): array
{
    $facts = built('md/facts.json');
    $pages = built('md/index.json');
    $tool = array_column(tools($facts, $pages), null, 'name')[is_string($params->name ?? null) ? $params->name : ''] ?? throw new Refusal(-32602, 'Unknown tool');
    $args = $params->arguments ?? new stdClass();
    if (!$args instanceof stdClass) {
        throw new Refusal(-32602, 'Invalid params: arguments must be an object');
    }
    $args = (array) $args;
    $wrong = wrongArgument($tool['inputSchema'], $args);
    if ($wrong !== null) {
        // From 2025-11-25 a wrong value is a tool result the model can read and correct; before, a protocol error.
        return $version >= '2025-11-25' ? ['content' => [['type' => 'text', 'text' => $wrong]], 'isError' => true] : throw new Refusal(-32602, $wrong);
    }
    if ($tool['name'] === 'read_page') {
        $file = $args['path'] === '/' ? '/index' : $pages[array_search($args['path'], array_column($pages, 'path'), true)]['path'];
        $text = @file_get_contents(__DIR__ . "/md$file.markdown");
        return $text === false ? throw new RuntimeException() : ['content' => [['type' => 'text', 'text' => $text]], 'isError' => false];
    }
    $data = match ($tool['name']) {
        'about_wecanwhen' => array_diff_key($facts, ['plans' => 0, 'help' => 0]),
        'get_prices' => prices($facts['plans'], $args['currency']),
        'get_help' => ['topic' => $args['topic'], 'questions' => array_values(array_map(
            fn($h) => array_intersect_key($h, ['q' => 0, 'a' => 0, 'url' => 0]),
            array_filter($facts['help'], fn($h) => $h['topic'] === $args['topic']),
        ))],
        'list_pages' => ['pages' => array_values(array_map(
            fn($p) => array_intersect_key($p, ['path' => 0, 'url' => 0, 'title' => 0, 'description' => 0, 'language' => 0]),
            array_filter($pages, fn($p) => $p['language'] === ($args['language'] ?? $p['language'])),
        ))],
    };
    return ['content' => [['type' => 'text', 'text' => json($data, JSON_PRETTY_PRINT)]], 'structuredContent' => $data, 'isError' => false];
}

/** A request of 2026-07-28 must say the same in its headers as in its body. */
function checkModern(stdClass $message, stdClass $params, ?string $claimed, string $header): void
{
    $all = [MODERN, ...LEGACY];
    if ($claimed !== null && $claimed !== $header) {
        throw new Refusal(-32020, 'Header mismatch: MCP-Protocol-Version must be the protocol version in _meta', 400);
    }
    if (!in_array($header, $all, true)) {
        throw new Refusal(-32022, 'Unsupported protocol version', 400, ['supported' => $all, 'requested' => $header]);
    }
    if ($header !== MODERN) {
        return;
    }
    if ($claimed === null || !(($params->_meta->{META . 'clientCapabilities'} ?? null) instanceof stdClass)) {
        throw new Refusal(-32602, 'Invalid params: _meta must have ' . META . 'protocolVersion and ' . META . 'clientCapabilities', 400);
    }
    if (trim($_SERVER['HTTP_MCP_METHOD'] ?? '') !== $message->method) {
        throw new Refusal(-32020, 'Header mismatch: Mcp-Method must be the method in the body', 400);
    }
    if ($message->method === 'tools/call') {
        $name = trim($_SERVER['HTTP_MCP_NAME'] ?? '');
        if (preg_match('/^=\?base64\?(.*)\?=$/', $name, $m)) {
            $name = base64_decode($m[1], true);
        }
        if ($name !== ($params->name ?? null)) {
            throw new Refusal(-32020, 'Header mismatch: Mcp-Name must be the tool name in the body', 400);
        }
    }
}

function result(stdClass $message, bool $inBatch): array|stdClass
{
    $params = $message->params ?? new stdClass();
    if (!$params instanceof stdClass) {
        throw new Refusal(-32602, 'Invalid params: params must be an object');
    }
    $claimed = $params->_meta->{META . 'protocolVersion'} ?? null;
    if ($claimed !== null && !is_string($claimed)) {
        throw new Refusal(-32602, 'Invalid params: the protocol version must be a string', 400);
    }
    if ($message->method === 'initialize' && $claimed === null) {
        if ($inBatch) {
            throw new Refusal(-32600, 'initialize must not be part of a batch');
        }
        $asked = $params->protocolVersion ?? null;
        if (!is_string($asked)) {
            throw new Refusal(-32602, 'Invalid params: protocolVersion is missing');
        }
        return ['protocolVersion' => in_array($asked, LEGACY, true) ? $asked : LEGACY[0], 'capabilities' => ['tools' => new stdClass()], 'serverInfo' => serverInfo()];
    }
    // The header came with 2025-06-18: without it, and without a version in the body, it is the version before.
    $version = trim($_SERVER['HTTP_MCP_PROTOCOL_VERSION'] ?? '') ?: ($claimed === null ? '2025-03-26' : '');
    checkModern($message, $params, $claimed, $version);
    $modern = $version === MODERN;
    if ($message->method === 'tools/list' && isset($params->cursor)) {
        throw new Refusal(-32602, 'Invalid params: there is only one page of tools');
    }
    $result = match (true) {
        $message->method === 'tools/list' => ['tools' => tools(built('md/facts.json'), built('md/index.json'))],
        $message->method === 'tools/call' => callTool($params, $version),
        $message->method === 'server/discover' && $modern => ['supportedVersions' => [MODERN, ...LEGACY], 'capabilities' => ['tools' => new stdClass()]],
        $message->method === 'ping' && !$modern => new stdClass(),
        default => throw new Refusal(-32601, 'Method not found', $modern ? 404 : 200),
    };
    if (!$modern) {
        return $result;
    }
    $cache = $message->method === 'tools/call' ? [] : ['ttlMs' => 3600000, 'cacheScope' => 'public'];
    return ['resultType' => 'complete'] + $result + $cache + ['_meta' => [META . 'serverInfo' => serverInfo()]];
}

/** One message in: HTTP status and the answer, or no answer for a notification. */
function answer(mixed $message, bool $inBatch = false): array
{
    if (!$message instanceof stdClass || ($message->jsonrpc ?? null) !== '2.0') {
        return [400, failure(new Refusal(-32600, 'Not a JSON-RPC 2.0 message'))];
    }
    if (!isset($message->method) && (property_exists($message, 'result') || property_exists($message, 'error'))) {
        return [202, null]; // An answer to us: older versions allow it, and we never ask.
    }
    $isRequest = property_exists($message, 'id');
    $id = $message->id ?? null;
    if (!is_string($message->method ?? null) || ($isRequest && !is_int($id) && !is_string($id))) {
        return [400, failure(new Refusal(-32600, 'Not a JSON-RPC 2.0 request'))];
    }
    if (!$isRequest) {
        return [202, null];
    }
    try {
        return [200, ['jsonrpc' => '2.0', 'id' => $id, 'result' => result($message, $inBatch)]];
    } catch (Refusal $e) {
        return [$e->http, failure($e, $id)];
    } catch (Throwable) {
        return [500, failure(new Refusal(-32603, 'Internal error'), $id)];
    }
}

function refuse(int $status, int $code, string $message): never
{
    send($status, failure(new Refusal($code, $message)));
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID');
    header('Access-Control-Max-Age: 86400');
    send(204);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST, OPTIONS');
    refuse(405, -32600, 'This address is an MCP server for AI apps and answers POST only. The website is https://wecanwhen.app/');
}
if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
    refuse(415, -32600, 'Content-Type must be application/json');
}
$body = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_BODY ? false : file_get_contents('php://input', false, null, 0, MAX_BODY + 1);
if ($body === false || strlen($body) > MAX_BODY) {
    refuse(413, -32600, 'The request is too big');
}
try {
    $message = json_decode($body, false, 32, JSON_THROW_ON_ERROR);
} catch (JsonException) {
    refuse(400, -32700, 'Parse error');
}
if (!is_array($message)) {
    send(...answer($message));
}
// Only 2025-03-26 has batches, and it has no version header.
if (!in_array(trim($_SERVER['HTTP_MCP_PROTOCOL_VERSION'] ?? ''), ['', '2025-03-26'], true) || !$message || count($message) > MAX_BATCH) {
    refuse(400, -32600, 'Batches are only for protocol version 2025-03-26, with 1 to ' . MAX_BATCH . ' messages');
}
$answers = array_values(array_filter(array_map(fn($m) => answer($m, true)[1], $message)));
send($answers ? 200 : 202, $answers ?: null);
