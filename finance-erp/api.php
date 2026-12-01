<?php
declare(strict_types=1);
date_default_timezone_set('Asia/Colombo');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');
function reply(array $body,int $status=200): never {http_response_code($status);echo json_encode($body,JSON_THROW_ON_ERROR|JSON_INVALID_UTF8_SUBSTITUTE);exit;}
function pick(array $record,array $keys): array {return array_intersect_key($record,array_flip($keys));}
function decode_record(?string $raw): array {if(!$raw)throw new RuntimeException('Missing stored record');$x=json_decode($raw,true,512,JSON_THROW_ON_ERROR);if(!is_array($x))throw new RuntimeException('Invalid record');return $x;}
function rows(PDO $pdo,string $sql): array {return $pdo->query($sql)->fetchAll();}
try {
    $path=getenv('CAMY_FINANCE_CONFIG');
    if(!$path||!is_file($path))reply(['message'=>'Finance configuration is missing. See deployment guide.'],503);
    $real=realpath($path);$root=realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__);
    if(!$real||!$root||str_starts_with($real,$root.DIRECTORY_SEPARATOR)||$real===$root)reply(['message'=>'Finance configuration must be outside the document root.'],503);
    $cfg=json_decode(file_get_contents($real),true,512,JSON_THROW_ON_ERROR);
    $local=in_array($_SERVER['REMOTE_ADDR']??'', ['127.0.0.1','::1'],true)&&($cfg['allowLocalHttp']??false)===true;
    $https=(!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off');
    if(!$https&&!$local)reply(['message'=>'HTTPS required.'],403);
    ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');
    session_name('CAMYFINANCE');session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>!$local,'httponly'=>true,'samesite'=>'Strict']);session_start();
    $action=$_GET['action']??'session';$method=$_SERVER['REQUEST_METHOD']??'GET';
    $accounts=$cfg['accounts']??[];
    if(!is_array($accounts)||!$accounts)reply(['message'=>'Finance accounts are not configured.'],503);
    if(!empty($_SESSION['email'])&&(!isset($accounts[$_SESSION['email']])||!hash_equals((string)$accounts[$_SESSION['email']],(string)($_SESSION['accountHash']??''))||time()-(int)($_SESSION['seen']??0)>1800)){$_SESSION=[];session_regenerate_id(true);}
    if($action==='session'&&$method==='GET'){$_SESSION['csrf']??=bin2hex(random_bytes(32));if(isset($_SESSION['email']))$_SESSION['seen']=time();reply(['authenticated'=>isset($_SESSION['email']),'email'=>$_SESSION['email']??null,'csrf'=>$_SESSION['csrf']]);}
    if($method==='POST'){
        if(!hash_equals((string)($_SESSION['csrf']??'invalid'),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')))reply(['message'=>'Refresh the page and try again.'],403);
        if($action==='login'){
            $raw=file_get_contents('php://input',false,null,0,8193);if(strlen($raw)>8192)reply(['message'=>'Invalid request.'],400);
            $input=json_decode($raw,true,512,JSON_THROW_ON_ERROR);$email=strtolower(trim((string)($input['email']??'')));$pass=(string)($input['password']??'');
            if(strlen($email)>190||strlen($pass)>1024)reply(['message'=>'Invalid credentials.'],401);
            // Persistent per-address limit; file is outside public root and not in CAMY database.
            $dir=dirname($real).'/finance-throttle';if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new RuntimeException('Rate limit unavailable');
            $f=fopen($dir.'/'.hash('sha256',$_SERVER['REMOTE_ADDR']??'unknown').'.json','c+');if(!$f||!flock($f,LOCK_EX))throw new RuntimeException('Rate limit unavailable');
            $state=json_decode(stream_get_contents($f)?:'[]',true);$now=time();$tries=array_values(array_filter(is_array($state)?$state:[],fn($t)=>is_int($t)&&$t>$now-900));
            if(count($tries)>=8){flock($f,LOCK_UN);fclose($f);reply(['message'=>'Too many attempts. Try again in 15 minutes.'],429);}
            $tries[]=$now;rewind($f);ftruncate($f,0);fwrite($f,json_encode($tries));fflush($f);flock($f,LOCK_UN);fclose($f);
            $hash=$accounts[$email]??'';if(!is_string($hash)||!password_verify($pass,$hash))reply(['message'=>'Invalid credentials.'],401);
            session_regenerate_id(true);$_SESSION=['email'=>$email,'accountHash'=>$hash,'seen'=>time(),'csrf'=>bin2hex(random_bytes(32))];reply(['authenticated'=>true,'email'=>$email,'csrf'=>$_SESSION['csrf']]);
        }
        if($action==='logout'){$_SESSION=[];session_destroy();setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>'/','secure'=>!$local,'httponly'=>true,'samesite'=>'Strict']);reply(['ok'=>true]);}
    }
    if($action!=='data'||$method!=='GET')reply(['message'=>'Not found.'],404);
    if(empty($_SESSION['email']))reply(['message'=>'Sign in required.'],401);
    $_SESSION['seen']=time();session_write_close();
    $db=$cfg['database']??[];if(empty($db['user'])||empty($db['password'])||empty($db['name'])||$db['user']==='root')throw new RuntimeException('Read-only database credentials required');
    $pdo=new PDO('mysql:host='.($db['host']??'127.0.0.1').';port='.(int)($db['port']??3306).';dbname='.$db['name'].';charset=utf8mb4',$db['user'],$db['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
    $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');$pdo->exec('START TRANSACTION READ ONLY');
    $orders=[];$direct=[];$people=[];$settlements=[];$requests=[];
    foreach(rows($pdo,'SELECT o.id,o.status,o.total,o.delivered_at,o.record_json,p.client_total,p.camy_cost,p.payout_amount,p.collection_status,p.collected_at,p.payout_status,p.paid_at,p.order_id AS ledger_id FROM shop_orders o LEFT JOIN entrepreneur_payouts p ON p.order_id=o.id') as $r){
        $o=pick(decode_record($r['record_json']),['orderMode','createdBy','createdByUserId','entrepreneur','entrepreneurId','product','deliveredAt','returnedAt','return']);
        $o['id']=$r['id'];$o['status']=$r['status'];$o['amount']=$r['total'];$o['deliveredAt']=$o['deliveredAt']??$r['delivered_at'];$o['return']=pick($o['return']??[],['receivedAt','refundStatus','refundAmount','refundedAt']);
        $o['ledger']=$r['ledger_id']?pick($r,['client_total','camy_cost','payout_amount','collection_status','collected_at','payout_status','paid_at']):null;$orders[]=$o;
    }
    foreach(rows($pdo,'SELECT id,fulfilment_status,record_json FROM direct_sales') as $r){$s=decode_record($r['record_json']);$o=pick($s,['customer','total','businessStatus','releasedAt','returnedAt','saleDate','paymentStatus']);$o['id']=$r['id'];$o['fulfilmentStatus']=$r['fulfilment_status'];$o['payments']=array_map(fn($p)=>pick($p,['id','amount','method','status','date','verifiedAt']),$s['payments']??[]);$o['refunds']=array_map(fn($p)=>pick($p,['id','amount','date','method']),$s['refunds']??[]);$direct[]=$o;}
    foreach(rows($pdo,'SELECT member_id,record_json FROM entrepreneur_directory') as $r){$p=pick(decode_record($r['record_json']),['name','credit','used','sales','stage','active']);$p['id']=$r['member_id'];$people[]=$p;}
    foreach(rows($pdo,'SELECT id,entrepreneur_member_id,amount,status,record_json FROM credit_settlement_requests') as $r){$s=pick(decode_record($r['record_json']),['verifiedAt','reviewedAt','method']);$settlements[]=$s+['id'=>$r['id'],'entrepreneurId'=>$r['entrepreneur_member_id'],'amount'=>$r['amount'],'status'=>$r['status']];}
    foreach(rows($pdo,'SELECT id,status,total,entrepreneur_member_id,record_json FROM stock_supply_requests WHERE record_json IS NOT NULL') as $r){$s=pick(decode_record($r['record_json']),['creditDueAt','creditRepaymentStatus','dispatchedAt']);$requests[]=$s+['id'=>$r['id'],'status'=>$r['status'],'total'=>$r['total'],'entrepreneurId'=>$r['entrepreneur_member_id']];}
    $products=rows($pdo,"SELECT code,name,category,price,stock FROM products WHERE status='active' ORDER BY name");
    $pdo->exec('COMMIT');
    reply(['asOf'=>date(DATE_ATOM),'orders'=>$orders,'directSales'=>$direct,'people'=>$people,'settlements'=>$settlements,'requests'=>$requests,'products'=>$products]);
} catch(Throwable $e){error_log('CAMY Finance: '.$e->getMessage());reply(['message'=>'Unable to load finance data. Contact the system administrator. No figures were generated.'],500);}
