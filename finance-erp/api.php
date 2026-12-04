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

function finance_admins(array $cfg): array {
    $accounts=$cfg['accounts']??[];
    if(isset($cfg['financeAdmins']))return is_array($cfg['financeAdmins'])?array_values(array_intersect($cfg['financeAdmins'],array_keys($accounts))):[];
    // Backward-compatible bootstrap only when exactly one existing account exists.
    return count($accounts)===1?array_keys($accounts):[];
}
function finance_is_admin(array $cfg,string $email): bool {return in_array($email,finance_admins($cfg),true);}
function finance_body(): array {
    $raw=file_get_contents('php://input',false,null,0,8193);
    if($raw===false||strlen($raw)>8192)reply(['message'=>'Invalid request.'],400);
    $v=json_decode($raw,true);if(!is_array($v))reply(['message'=>'Invalid request.'],400);return $v;
}
function finance_new_password($value): string {
    if(!is_string($value)||strlen($value)<12||strlen($value)>72||str_contains($value,"\0"))reply(['message'=>'Use a unique password of 12–72 bytes.'],422);
    return $value;
}
function finance_require_current(array $cfg,array $body): void {
    $hash=$cfg['accounts'][$_SESSION['email']??'']??null;$pass=$body['currentPassword']??null;
    if(!is_string($hash)||!is_string($pass)||strlen($pass)>1024||!password_verify($pass,$hash))reply(['message'=>'Current password is incorrect.'],403);
}
function finance_account_write(string $path,string $action,array $body): array {
    // No database mutation. Lock the private file via a stable sidecar, re-read it and
    // revalidate the current session, then replace it atomically in the same directory.
    $lock=fopen($path.'.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('Account lock unavailable');
    $tmp=null;
    try{
        $cfg=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
        $email=(string)($_SESSION['email']??'');$hash=$cfg['accounts'][$email]??null;
        if(!$hash||!hash_equals($hash,(string)($_SESSION['accountHash']??'')))reply(['message'=>'Sign in again.'],401);
        finance_require_current($cfg,$body);
        $cfg['financeAdmins']=finance_admins($cfg);
        if($action==='change-password'){
            $new=finance_new_password($body['newPassword']??null);
            if(password_verify($new,$hash))reply(['message'=>'Choose a different password.'],422);
            $cfg['accounts'][$email]=password_hash($new,PASSWORD_DEFAULT);
        }elseif($action==='add-user'){
            if(!finance_is_admin($cfg,$email))reply(['message'=>'Finance administrator access required.'],403);
            $target=strtolower(trim((string)($body['email']??'')));
            if(strlen($target)>190||!filter_var($target,FILTER_VALIDATE_EMAIL))reply(['message'=>'Enter a valid email address.'],422);
            if(isset($cfg['accounts'][$target]))reply(['message'=>'This account already exists.'],409);
            $cfg['accounts'][$target]=password_hash(finance_new_password($body['newPassword']??null),PASSWORD_DEFAULT);
        }elseif($action==='remove-user'){
            if(!finance_is_admin($cfg,$email))reply(['message'=>'Finance administrator access required.'],403);
            $target=strtolower(trim((string)($body['email']??'')));
            if($target===$email||finance_is_admin($cfg,$target))reply(['message'=>'Administrator accounts are protected.'],403);
            if(!isset($cfg['accounts'][$target]))reply(['message'=>'Account not found.'],404);
            unset($cfg['accounts'][$target]);
        }else reply(['message'=>'Unknown action.'],404);
        $tmp=tempnam(dirname($path),'finance-account-');if($tmp===false)throw new RuntimeException('Private account file cannot be written');
        if(DIRECTORY_SEPARATOR!=='\\'&&!chmod($tmp,0600))throw new RuntimeException('Private account permissions failed');
        $json=json_encode($cfg,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
        if(file_put_contents($tmp,$json)!==strlen($json)||!rename($tmp,$path))throw new RuntimeException('Account configuration update failed');
        $tmp=null;return $cfg;
    }finally{if($tmp&&is_file($tmp))unlink($tmp);flock($lock,LOCK_UN);fclose($lock);}
}


function finance_cost_store(string $config): array {
    $path=$config.'.product-costs.json';
    if(!is_file($path))return ['revision'=>0,'items'=>[]];
    $store=json_decode(file_get_contents($path),true,512,JSON_THROW_ON_ERROR);
    if(!is_array($store)||!is_int($store['revision']??null)||!is_array($store['items']??null))throw new RuntimeException('Invalid product cost store');
    return $store;
}
function finance_cost_cents($v): ?int {
    if(!is_string($v)||!preg_match('/^(0|[1-9][0-9]{0,8})(?:\.([0-9]{1,2}))?$/D',$v,$m))return null;
    return (int)$m[1]*100+(int)str_pad($m[2]??'',2,'0');
}
function finance_save_costs(string $config,array $body,array $products): array {
    $lock=fopen($config.'.lock','c');if(!$lock||!flock($lock,LOCK_EX))throw new RuntimeException('Private finance lock unavailable');
    $tmp=null;
    try{
        $cfg=json_decode(file_get_contents($config),true,512,JSON_THROW_ON_ERROR);
        $email=(string)($_SESSION['email']??'');$hash=$cfg['accounts'][$email]??null;
        if(!is_string($hash)||!hash_equals($hash,(string)($_SESSION['accountHash']??'')))reply(['message'=>'Sign in again.'],401);
        if(!finance_is_admin($cfg,$email))reply(['message'=>'Finance Admin access required.'],403);
        $store=finance_cost_store($config);
        if(($body['revision']??null)!==$store['revision'])reply(['message'=>'Costs changed since your preview. Refresh and review the sheet again.'],409);
        $rows=$body['rows']??null;
        if(!is_array($rows)||!array_is_list($rows)||count($rows)<1||count($rows)>1000)reply(['message'=>'Upload between 1 and 1,000 cost rows.'],422);
        $byCode=[];foreach($products as $p)$byCode[(string)$p['code']]=$p;
        $updates=[];$seen=[];
        foreach($rows as $i=>$r){
            if(!is_array($r)||!is_string($r['code']??null)||!is_string($r['productId']??null))reply(['message'=>'Invalid row '.($i+1)],422);
            $code=$r['code'];$p=$byCode[$code]??null;$key=(string)($p['id']??'');
            if(!$p||$key!==$r['productId'])reply(['message'=>'Unknown or changed product code: '.$code],422);
            if(isset($seen[$key]))reply(['message'=>'Duplicate product code: '.$code],422);
            $seen[$key]=true;$cents=finance_cost_cents($r['unitCost']??null);
            if($cents===null)reply(['message'=>'Invalid unit cost for '.$code.'. Use a non-negative amount with up to two decimals.'],422);
            $updates[$key]=['code'=>$code,'unitCostCents'=>$cents,'updatedAt'=>date(DATE_ATOM),'updatedBy'=>$email];
        }
        foreach($updates as $key=>$value)$store['items'][$key]=$value;
        $store['revision']++;
        $path=$config.'.product-costs.json';$tmp=tempnam(dirname($config),'finance-cost-');
        if($tmp===false)throw new RuntimeException('Private cost file cannot be written');
        if(DIRECTORY_SEPARATOR!=='\\'&&!chmod($tmp,0600))throw new RuntimeException('Private cost file permissions failed');
        $json=json_encode($store,JSON_PRETTY_PRINT|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
        if(file_put_contents($tmp,$json)!==strlen($json)||!rename($tmp,$path))throw new RuntimeException('Private cost update failed');
        $tmp=null;return $store;
    }finally{if($tmp&&is_file($tmp))unlink($tmp);flock($lock,LOCK_UN);fclose($lock);}
}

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
    if($action==='session'&&$method==='GET'){$_SESSION['csrf']??=bin2hex(random_bytes(32));if(isset($_SESSION['email']))$_SESSION['seen']=time();reply(['authenticated'=>isset($_SESSION['email']),'email'=>$_SESSION['email']??null,'csrf'=>$_SESSION['csrf'],'admin'=>isset($_SESSION['email'])&&finance_is_admin($cfg,$_SESSION['email'])]);}
    if($method==='POST'){
        if(!hash_equals((string)($_SESSION['csrf']??'invalid'),(string)($_SERVER['HTTP_X_CSRF_TOKEN']??'')))reply(['message'=>'Refresh the page and try again.'],403);
        if($action==='login'){
            $raw=file_get_contents('php://input',false,null,0,8193);if($raw===false||strlen($raw)>8192)reply(['message'=>'Invalid request.'],400);
            $input=json_decode($raw,true);if(!is_array($input))reply(['message'=>'Invalid request.'],400);$email=strtolower(trim((string)($input['email']??'')));$pass=(string)($input['password']??'');
            if(strlen($email)>190||strlen($pass)>1024)reply(['message'=>'Invalid credentials.'],401);
            // Persistent per-address limit; file is outside public root and not in CAMY database.
            $dir=dirname($real).'/finance-throttle';if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new RuntimeException('Rate limit unavailable');
            $f=fopen($dir.'/'.hash('sha256',$_SERVER['REMOTE_ADDR']??'unknown').'.json','c+');if(!$f||!flock($f,LOCK_EX))throw new RuntimeException('Rate limit unavailable');
            $state=json_decode(stream_get_contents($f)?:'[]',true);$now=time();$tries=array_values(array_filter(is_array($state)?$state:[],fn($t)=>is_int($t)&&$t>$now-900));
            if(count($tries)>=8){flock($f,LOCK_UN);fclose($f);reply(['message'=>'Too many attempts. Try again in 15 minutes.'],429);}
            $hash=$accounts[$email]??'';$valid=is_string($hash)&&password_verify($pass,$hash);
            if(!$valid){$tries[]=$now;rewind($f);ftruncate($f,0);fwrite($f,json_encode($tries));fflush($f);flock($f,LOCK_UN);fclose($f);reply(['message'=>'Invalid credentials.'],401);}
            rewind($f);ftruncate($f,0);fwrite($f,'[]');fflush($f);flock($f,LOCK_UN);fclose($f);
            session_regenerate_id(true);$_SESSION=['email'=>$email,'accountHash'=>$hash,'seen'=>time(),'csrf'=>bin2hex(random_bytes(32))];reply(['authenticated'=>true,'email'=>$email,'csrf'=>$_SESSION['csrf'],'admin'=>finance_is_admin($cfg,$email)]);
        }
        if($action==='logout'){$_SESSION=[];session_destroy();setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>'/','secure'=>!$local,'httponly'=>true,'samesite'=>'Strict']);reply(['ok'=>true]);}

        if(in_array($action,['change-password','add-user','remove-user'],true)){
            if(empty($_SESSION['email']))reply(['message'=>'Sign in required.'],401);
            $updated=finance_account_write($real,$action,finance_body());
            if($action==='change-password'){
                // Revoke other sessions; require a new login after password change.
                $_SESSION=[];session_destroy();
                setcookie(session_name(),'', ['expires'=>time()-3600,'path'=>'/','secure'=>!$local,'httponly'=>true,'samesite'=>'Strict']);
            }
            reply(['ok'=>true]);
        }
    }
    if($action==='settings'&&$method==='GET'){
        if(empty($_SESSION['email']))reply(['message'=>'Sign in required.'],401);
        $_SESSION['seen']=time();$email=$_SESSION['email'];$admin=finance_is_admin($cfg,$email);$list=[];
        if($admin)foreach($accounts as $address=>$unused)$list[]=['email'=>$address,'role'=>finance_is_admin($cfg,$address)?'Finance Admin':'Finance Viewer'];
        reply(['email'=>$email,'admin'=>$admin,'users'=>$list]);
    }
    $saveCosts=$action==='save-product-costs'&&$method==='POST';
    if(!$saveCosts&&($action!=='data'||$method!=='GET'))reply(['message'=>'Not found.'],404);
    if(empty($_SESSION['email']))reply(['message'=>'Sign in required.'],401);
    $_SESSION['seen']=time();
    if($saveCosts&&!finance_is_admin($cfg,$_SESSION['email']))reply(['message'=>'Finance Admin access required.'],403);
    $admin=finance_is_admin($cfg,$_SESSION['email']);
    if(!$saveCosts)session_write_close();
    $db=$cfg['database']??[];if(empty($db['user'])||empty($db['password'])||empty($db['name'])||$db['user']==='root')throw new RuntimeException('Read-only database credentials required');
    $pdo=new PDO('mysql:host='.($db['host']??'127.0.0.1').';port='.(int)($db['port']??3306).';dbname='.$db['name'].';charset=utf8mb4',$db['user'],$db['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::ATTR_EMULATE_PREPARES=>false]);
    $pdo->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');$pdo->exec('START TRANSACTION READ ONLY');
    $products=rows($pdo,"SELECT id,code,name,category,price,billing_price,delivery_cost,packaging_cost,free_delivery,stock FROM products WHERE status='active' ORDER BY name");
    if($saveCosts){
        $pdo->exec('COMMIT');
        $raw=file_get_contents('php://input',false,null,0,262145);
        if($raw===false||strlen($raw)>262144)reply(['message'=>'Cost sheet is too large.'],413);
        $body=json_decode($raw,true);if(!is_array($body))reply(['message'=>'Invalid cost sheet.'],400);
        $store=finance_save_costs($real,$body,$products);
        reply(['ok'=>true,'revision'=>$store['revision']]);
    }
    $orders=[];$direct=[];$people=[];$settlements=[];$requests=[];
    foreach(rows($pdo,'SELECT o.id,o.entrepreneur_member_id,o.status,o.total,o.created_at,o.delivered_at,o.record_json,p.client_total,p.camy_cost,p.payout_amount,p.collection_status,p.collected_at,p.payout_status,p.paid_at,p.payout_reference,p.order_id AS ledger_id FROM shop_orders o LEFT JOIN entrepreneur_payouts p ON p.order_id=o.id') as $r){
        $o=pick(decode_record($r['record_json']),['orderMode','createdBy','createdByUserId','entrepreneur','entrepreneurId','customer','product','qty','date','createdAt','deliveredAt','returnedAt','return','items','entrepreneurMargin']);
        $o['id']=$r['id'];$o['entrepreneurId']=$r['entrepreneur_member_id'];$o['createdAt']=$o['createdAt']??$r['created_at'];$o['items']=array_map(fn($i)=>pick($i,['name','code','qty','price','camyPrice']),$o['items']??[]);$o['status']=$r['status'];$o['amount']=$r['total'];$o['deliveredAt']=$o['deliveredAt']??$r['delivered_at'];$o['return']=pick($o['return']??[],['receivedAt','refundStatus','refundAmount','refundedAt']);
        $o['ledger']=$r['ledger_id']?pick($r,['client_total','camy_cost','payout_amount','collection_status','collected_at','payout_status','paid_at','payout_reference']):null;$orders[]=$o;
    }
    foreach(rows($pdo,'SELECT id,entrepreneur_member_id,sale_date,payment_status,fulfilment_status,record_json FROM direct_sales') as $r){$s=decode_record($r['record_json']);$o=pick($s,['customer','customerType','total','businessStatus','releasedAt','returnedAt','saleDate','paymentStatus']);$o['id']=$r['id'];$o['entrepreneurId']=$r['entrepreneur_member_id'];$o['saleDate']=$r['sale_date'];$o['paymentStatus']=$r['payment_status'];$o['customer']=$s['customer']??($s['buyer']['name']??'');$o['items']=array_map(fn($i)=>pick($i,['name','code','qty','finalUnitPrice','lineTotal']),$s['items']??[]);$o['fulfilmentStatus']=$r['fulfilment_status'];$o['payments']=array_map(fn($p)=>pick($p,['id','amount','method','status','date','verifiedAt']),$s['payments']??[]);$o['refunds']=array_map(fn($p)=>pick($p,['id','amount','date','method']),$s['refunds']??[]);$direct[]=$o;}
    foreach(rows($pdo,'SELECT member_id,record_json FROM entrepreneur_directory') as $r){$p=pick(decode_record($r['record_json']),['name','credit','used','sales','stage','active','joined','city','email','phone']);$p['id']=$r['member_id'];$people[]=$p;}
    foreach(rows($pdo,'SELECT id,entrepreneur_member_id,amount,status,record_json FROM credit_settlement_requests') as $r){$s=pick(decode_record($r['record_json']),['verifiedAt','reviewedAt','method','createdAt','requestId','reference']);$settlements[]=$s+['id'=>$r['id'],'entrepreneurId'=>$r['entrepreneur_member_id'],'amount'=>$r['amount'],'status'=>$r['status']];}
    foreach(rows($pdo,'SELECT id,status,total,entrepreneur_member_id,payment_reference,created_at,reviewed_at,record_json FROM stock_supply_requests WHERE record_json IS NOT NULL') as $r){$s=pick(decode_record($r['record_json']),['entrepreneurName','creditMode','paymentMethod','creditDueAt','creditRepaymentStatus','dispatchedAt','createdAt','updatedAt','creditIssuedAt','creditIssuedAmount','creditPaidAt','items']);$s['createdAt']=$s['createdAt']??$r['created_at'];$s['reviewedAt']=$r['reviewed_at'];$s['paymentReference']=$r['payment_reference'];$s['items']=array_map(fn($i)=>pick($i,['productId','name','code','qty','price','camyPrice']),$s['items']??[]);$requests[]=$s+['id'=>$r['id'],'status'=>$r['status'],'total'=>$r['total'],'entrepreneurId'=>$r['entrepreneur_member_id']];}
    $pdo->exec('COMMIT');
    $costs=finance_cost_store($real);
    reply(['asOf'=>date(DATE_ATOM),'orders'=>$orders,'directSales'=>$direct,'people'=>$people,'settlements'=>$settlements,'requests'=>$requests,'products'=>$products,'productCosts'=>$costs,'canEditProductCosts'=>$admin]);
} catch(Throwable $e){error_log('CAMY Finance: '.$e->getMessage());reply(['message'=>'Unable to load finance data. Contact the system administrator. No figures were generated.'],500);}
