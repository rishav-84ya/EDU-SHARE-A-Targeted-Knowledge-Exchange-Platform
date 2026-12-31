<?php
declare(strict_types=1);
require_once __DIR__.'/db_connect.php';
$path = parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
$cfg = json_decode(file_get_contents(__DIR__.'/config.json'),true);
$q = json_decode(file_get_contents(__DIR__.'/queries.json'),true);
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
header('Cache-Control: private, no-store');
if(isset($cfg['aliases'][basename($path)])){
    header('Location: /#'.$cfg['aliases'][basename($path)]);exit;
}
if(in_array($path,['/','/index.html','/app.js','/style.css','/campus.webp'],true)){
    $file=$path==='/'?'/index.html':$path;
    header('Content-Type: '.['html'=>'text/html','css'=>'text/css','js'=>'application/javascript','webp'=>'image/webp'][pathinfo($file, PATHINFO_EXTENSION)]);
    readfile(__DIR__.'/public'.$file);exit;
}
function respond($value,int $status=200):never{
    http_response_code($status);header('Content-Type: application/json');echo json_encode($value);exit;
}
function check($ok,string $error='Check your submission',int $status=400):void{
    if(!$ok)respond(['error'=>$error],$status);
}
function num($v):int{
    check(filter_var($v,FILTER_VALIDATE_INT)!==false && (int)$v>0);return (int)$v;
}
function field($v,int $max):string{
    check(is_string($v)&&trim($v)!==''&&strlen(trim($v))<=$max);return trim($v);
}
function run(string $query,...$args):PDOStatement{
    global $db;
    $stmt=$db->prepare($query);$stmt->execute($args);return $stmt;
}
function cookie(string $value):void{
    setcookie('edu',$value,['expires'=>time()+($value?86400:-3600),'path'=>'/','secure'=>!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','httponly'=>true,'samesite'=>'Lax']);
}
function validFile(string $name,string $data):string{
    $ext=strtolower(pathinfo($name,PATHINFO_EXTENSION));
    $ok=match($ext){
        'pdf'=>str_starts_with($data,'%PDF-'),
        'txt'=>preg_match('//u',$data)&&!str_contains($data,chr(0)),
        'doc','xls','ppt'=>bin2hex(substr($data,0,8))==='d0cf11e0a1b11ae1',
        'docx','xlsx','pptx'=>bin2hex(substr($data,0,4))==='504b0304'&&str_contains($data,['docx'=>'word/','xlsx'=>'xl/','pptx'=>'ppt/'][$ext]),
        default=>false
    };
    check($ok&&strlen($name)<=200&&strlen($data)>0,'Unsupported file or format mismatch',415);
    return preg_replace('/[^a-zA-Z0-9._ -]/','_',$name);
}
try{
    if($path==='/health')respond(['service'=>'EDU-SHARE','version'=>2,'teacherRegistration'=>true]);
    check(str_starts_with($path,'/api/'),'Not found',404);
    $action=substr($path,5);
    $db=database();
    $key=hash('sha256',$_COOKIE['edu']??'');
    $now=time()*1000;
    $user=run($q['auth'],$key,$now)->fetch();
    if($_SERVER['REQUEST_METHOD']==='GET'){
        if($action==='state'){
            $state=['user'=>$user?:null,'universities'=>run($q['universities'])->fetchAll(),'teacherRegistration'=>true];
            if($user){
                foreach(['subjects','courses','departments','teachers'] as $table)$state[$table]=run($q[$table])->fetchAll();
                foreach(['schools','materials','notices','owned'] as $table)$state[$table]=run($q[$table],$user['id'])->fetchAll();
                $state['summary']=run($q['summary'])->fetch();
            }
            respond($state);
        }
        check($user,'Sign in first',401);
        if($action==='file'){
            $mid=num($_GET['id']??0);
            $name=run('SELECT filename FROM materials WHERE id=?',$mid)->fetchColumn();
            check($name,'File not found',404);
            $ext=strtolower(pathinfo($name,PATHINFO_EXTENSION));
            $mode=in_array($ext,['txt','pdf'])&&!isset($_GET['download'])?'inline':'attachment';
            header("Content-Security-Policy: sandbox; default-src 'none'");
            header('Content-Type: '.$cfg['types'][$ext]);
            header('Content-Disposition: '.$mode.'; filename="'.$name.'"');
            foreach(run($q['chunks'],$mid) as $piece)echo $piece['data'];
            exit;
        }
        respond(['error'=>'Not found'],404);
    }
    check($_SERVER['REQUEST_METHOD']==='POST','Method not allowed',405);
    check(($_SERVER['HTTP_X_EDU']??'')==='1','Use this site to submit forms',403);
    $b=$action==='upload'?$_POST:json_decode(file_get_contents('php://input'),true);
    check(is_array($b),'Malformed submission');
    if($action==='logout'){
        run('DELETE FROM sessions WHERE token=?',$key);cookie('');respond(['ok'=>true]);
    }
    if(in_array($action,['register','login'])){
        $address=hash('sha256',$_SERVER['REMOTE_ADDR']);
        run('DELETE FROM attempts WHERE expires<=?',$now);
        run('INSERT INTO attempts(address,hits,expires) VALUES (?,1,?) ON DUPLICATE KEY UPDATE hits=hits+1',$address,$now+600000);
        check(run('SELECT hits FROM attempts WHERE address=?',$address)->fetchColumn()<=30,'Try again in 10 minutes',429);
        $mail=strtolower(field($b['email']??'',190));$password=$b['password']??'';
        check(filter_var($mail,FILTER_VALIDATE_EMAIL)&&is_string($password)&&strlen($password)>=10&&strlen($password)<=72&&!str_contains($password,chr(0)),'Invalid email or password length');
        if($action==='register'){
            $role=$b['role']??'';
            check(in_array($role,['teacher','student'],true));
            $name=field($b['name']??'',100);
            $hash=password_hash($password,PASSWORD_DEFAULT);
            $db->beginTransaction();
            if(($b['university_id']??null)==='new'){
                $college=field($b['college']??'',140);
                $school=run($q['college'],$college)->fetchColumn();
                if(!$school){
                    run($q['newCollege'],$college);
                    $school=$db->lastInsertId();
                }
            }else $school=num($b['university_id']??0);
            check(run('SELECT id FROM universities WHERE id=?',$school)->fetchColumn(),'Select a college or university');
            run($q['register'],$name,$mail,$hash,$role,$school);
            $uid=$db->lastInsertId();
            $db->commit();
        }else{
            $who=run($q['login'],$mail)->fetch();
            check($who&&password_verify($password,$who['password']),'Incorrect email or password',401);
            $uid=$who['id'];
        }
        $token=bin2hex(random_bytes(32));
        run('DELETE FROM sessions WHERE expires<=? OR token=?',$now,$key);
        run($q['session'],hash('sha256',$token),$uid,$now+86400000);
        cookie($token);respond(['ok'=>true]);
    }
    check($user,'Sign in first',401);
    $uid=$user['id'];
    if($action==='favorite'){
        $kind=$b['kind']??'';check(in_array($kind,['material','university'],true));
        $table=$kind.'_favorites';$col=$kind.'_id';$ref=num($b['id']??0);
        $db->beginTransaction();
        run('SELECT id FROM users WHERE id=? FOR UPDATE',$uid);
        $saved=!run("DELETE FROM $table WHERE user_id=? AND $col=?",$uid,$ref)->rowCount();
        if($saved)run("INSERT INTO $table(user_id,$col) VALUES (?,?)",$uid,$ref);
        $db->commit();respond(['saved'=>$saved]);
    }
    if($action==='read'){run('DELETE FROM notices WHERE user_id=?',$uid);respond(['ok'=>true]);}
    check($user['user_type']==='teacher','Teacher access required',403);
    if($action==='delete'){
        check(run($q['remove'],num($b['id']??0),$uid)->rowCount(),'Only the uploader can delete this file',403);
        respond(['ok'=>true]);
    }
    if($action==='academic'){
        $table=$b['table']??'';
        check(is_string($table)&&array_key_exists($table,$cfg['parents']));
        $parent=$cfg['parents'][$table];
        if(!empty($b['id'])){
            $ref=num($b['id']);
            $db->beginTransaction();
            check(run($q['owner'].' FOR UPDATE',$table,$ref)->fetchColumn()===$uid,'Only the creator can edit this entry',403);
            if(($b['remove']??false)===true){
                run("DELETE FROM $table WHERE id=?",$ref);
                run($q['release'],$table,$ref);
            }
            else run("UPDATE $table SET name=? WHERE id=?",field($b['name']??'',140),$ref);
            $db->commit();
        }else{
            $values=[field($b['name']??'',140)];$fields='name';
            if($parent){$fields.=','.$parent;$values[]=num($b['parent']??0);}
            if($parent){
                $school=$table==='departments'?$values[1]:run($q[$table==='courses'?'departmentScope':'courseScope'],$values[1])->fetchColumn();
                check($school===$user['university_id'],'Choose your own college',403);
            }
            if($table==='subjects'){$fields.=',semester';$values[]=num($b['semester']??0);check($values[2]<=12);}
            $marks=implode(',',array_fill(0,count($values),'?'));
            $db->beginTransaction();
            run("INSERT INTO $table ($fields) VALUES ($marks)",...$values);
            run($q['claim'],$table,$db->lastInsertId(),$uid);
            $db->commit();
        }
        respond(['ok'=>true]);
    }
    if($action==='upload'){
        $subject=num($b['subject_id']??0);
        check(run($q['scope'],$subject)->fetchColumn()===$user['university_id'],'Use a subject in your university',403);
        $title=field($b['title']??'',160);$desc=$b['description']??'';
        $files=$_FILES['files']??null;
        check(is_string($desc)&&strlen($desc)<=2000&&is_array($files['name']??null)&&count($files['name'])<=5&&array_sum($files['size'])<=10485760,'Choose up to 5 files, 10 MiB total');
        $parts=[];
        foreach($files['name'] as $i=>$name){
            check($files['error'][$i]===UPLOAD_ERR_OK&&is_uploaded_file($files['tmp_name'][$i]),'Upload failed');
            $data=file_get_contents($files['tmp_name'][$i]);$parts[]=[validFile($name,$data),$data];
        }
        check(count($parts)>0);
        $db->beginTransaction();
        foreach($parts as [$name,$data]){
            run($q['insert'],$title,$desc,$name,strlen($data),gmdate('Y-m-d\TH:i:s.000\Z'),$subject,$uid);
            $mid=$db->lastInsertId();
            foreach(str_split($data,524288) as $seq=>$chunk)run('INSERT INTO chunks VALUES (?,?,?)',$mid,$seq,$chunk);
        }
        run($q['notify'],'New upload: '.$title,$user['university_id'],$uid);
        $db->commit();respond(['uploaded'=>count($parts)]);
    }
    respond(['error'=>'Not found'],404);
}catch(Throwable $e){
    if(isset($db)&&$db->inTransaction())$db->rollBack();
    if((int)$e->getCode()===23000)respond(['error'=>'Duplicate or referenced record. Check the selection.'],409);
    error_log('EDU request failed: '.get_class($e));respond(['error'=>'Unable to process request'],500);
}
