/**
 * Crea la cuenta única de StoreRadar, o cambia su contraseña (cierra las sesiones abiertas).
 * Uso:  npm run user:create -- <usuario>
 * La contraseña se pide por la terminal sin mostrarla; nunca va en la línea de comandos ni en el historial.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { hashPassword, passwordProblem, usernameProblem } from './auth.ts';
import { dbConfigFromEnv, Repo } from './db.ts';

function ask(question: string, hidden: boolean): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const out = new Writable({
      write(chunk, _enc, cb) {
        if (!muted) process.stdout.write(chunk);
        cb();
      },
    });
    const rl = createInterface({ input: process.stdin, output: out, terminal: true });
    process.stdout.write(question);
    muted = hidden;
    rl.question('', (answer) => {
      muted = false;
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    });
  });
}

const username = process.argv[2];
const problem = usernameProblem(username);
if (problem) {
  console.error(`${problem}\nUso: npm run user:create -- <usuario>`);
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error('Este comando necesita una terminal interactiva (en Docker: docker compose run --rm app ...).');
  process.exit(1);
}

const repo = new Repo(dbConfigFromEnv(process.env));
try {
  await repo.ensureSchema();
  const existing = await repo.findUser(username!);
  const count = await repo.userCount();
  if (!existing && count > 0) {
    console.error('Ya existe una cuenta con otro nombre. StoreRadar admite una sola cuenta; usa ese nombre para cambiar su contraseña.');
    process.exit(1);
  }
  const pw = await ask(existing ? 'Nueva contraseña (mínimo 10 caracteres): ' : 'Contraseña (mínimo 10 caracteres): ', true);
  const pwProblem = passwordProblem(pw);
  if (pwProblem) {
    console.error(pwProblem);
    process.exit(1);
  }
  const again = await ask('Repite la contraseña: ', true);
  if (again !== pw) {
    console.error('Las contraseñas no coinciden.');
    process.exit(1);
  }
  const hash = await hashPassword(pw);
  if (existing) {
    await repo.setPassword(existing.id, hash);
    console.log(`Contraseña de "${username}" actualizada. Se cerraron sus sesiones abiertas.`);
  } else {
    await repo.createUser(username!, hash);
    console.log(`Cuenta "${username}" creada.`);
  }
} finally {
  await repo.close();
}
